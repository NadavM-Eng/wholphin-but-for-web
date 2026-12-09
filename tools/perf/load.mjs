// Page-load benchmark: cold (empty cache) and warm (cached) loads of six pages in headless Edge, for Wholphin Web or the official Jellyfin web client.
//   node tools/perf/load.mjs [wholphin|jfweb] [runs=5]
// Per load: bytes on the wire (by host and kind), number of requests, first content (FCP), largest content (LCP),
// "settled" (last network response before 1 s of quiet = page usable and done loading), long tasks, JS heap.
import { APP, TS, launchEdge, signIn, signedInContext, trafficRecorder, save, stats, sleep, OUT } from './lib.mjs'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const which = process.argv[2] ?? 'wholphin'
const RUNS = Number(process.argv[3] ?? 5)
const ids = JSON.parse(readFileSync(path.join(OUT, 'ids.json'), 'utf8'))
const movies = ids.views.find((v) => v.name === 'Movies').id
const movie = ids.bbb[0].id
const series = ids.orbital[0].id

const PAGES =
  which === 'wholphin'
    ? [
        { key: 'home', url: '/', admin: false },
        { key: 'library', url: `/library/${movies}?tab=library` },
        { key: 'movie', url: `/item/${movie}` },
        { key: 'series', url: `/series/${series}` },
        { key: 'search', url: '/search?q=the' },
        { key: 'admin', url: '/admin', admin: true },
      ]
    : [
        { key: 'home', url: '/web/#/home' },
        { key: 'library', url: `/web/#/movies?topParentId=${movies}&collectionType=movies` },
        { key: 'movie', url: `/web/#/details?id=${movie}` },
        { key: 'series', url: `/web/#/details?id=${series}` },
        { key: 'search', url: '/web/#/search?query=the' },
        { key: 'admin', url: '/web/#/dashboard', admin: true },
      ]
const BASE = which === 'wholphin' ? APP : TS.url

/** jellyfin-web keeps its sign-in in localStorage `jellyfin_credentials` and its device id in `_deviceId2`. */
async function jfwebContext(browser, sess) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  const creds = {
    Servers: [
      {
        ManualAddress: TS.url,
        manualAddressOnly: true,
        Id: sess.serverInfo.Id,
        Name: sess.serverInfo.ServerName,
        AccessToken: sess.token,
        UserId: sess.user.Id,
        DateLastAccessed: Date.now(),
        LastConnectionMode: 2,
      },
    ],
  }
  await ctx.addInitScript(
    ({ creds, dev, origin }) => {
      if (location.origin !== origin) return
      try {
        if (!localStorage.getItem('jellyfin_credentials')) {
          localStorage.setItem('jellyfin_credentials', JSON.stringify(creds))
          localStorage.setItem('_deviceId2', dev)
        }
      } catch {}
    },
    { creds, dev: sess.deviceId, origin: new URL(TS.url).origin },
  )
  return ctx
}

const OBSERVE = () => {
  window.__perf = { lcp: 0, fcp: 0, long: 0, longN: 0 }
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__perf.lcp = e.startTime))).observe({ type: 'largest-contentful-paint', buffered: true })
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === 'first-contentful-paint' && (window.__perf.fcp = e.startTime))).observe({ type: 'paint', buffered: true })
  new PerformanceObserver((l) => l.getEntries().forEach((e) => ((window.__perf.long += Math.max(0, e.duration - 50)), window.__perf.longN++))).observe({ type: 'longtask', buffered: true })
}

function summarize(reqs, appOrigin) {
  const by = { app: 0, jellyfin: 0, other: 0 }
  const kinds = {}
  const hosts = {}
  let n = 0
  let cached = 0
  for (const r of reqs) {
    if (r.url.startsWith('data:') || r.url.startsWith('blob:')) continue
    n++
    const u = new URL(r.url)
    hosts[u.host] = (hosts[u.host] ?? 0) + 1
    const b = r.bytes ?? 0
    if (r.fromCache) cached++
    const who = u.origin === appOrigin ? 'app' : u.port === '8097' ? 'jellyfin' : 'other'
    by[who] += b
    kinds[r.type] = (kinds[r.type] ?? 0) + b
  }
  return { requests: n, fromCache: cached, bytes: by.app + by.jellyfin + by.other, byWho: by, byKind: kinds, hosts }
}

async function measure(ctx, url, appOrigin, windowMs = 0) {
  const page = await ctx.newPage()
  await page.addInitScript(OBSERVE)
  const rec = await trafficRecorder(page)
  await rec.cdp.send('Performance.enable')
  const t0 = Date.now()
  await page.goto(BASE + url, { waitUntil: 'commit' })
  const settledAt = await rec.quiet(1000, 30000)
  const perf = await page.evaluate(() => window.__perf)
  const nav = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0]
    return { ttfb: n?.responseStart ?? 0, dcl: n?.domContentLoadedEventEnd ?? 0 }
  })
  const m = Object.fromEntries((await rec.cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  const s = summarize(rec.finished(), appOrigin)
  let late = null
  if (windowMs) {
    // whatever the page still fetches on its own in the first `windowMs` after navigation (e.g. background checks)
    await sleep(Math.max(0, t0 + windowMs - Date.now()))
    const s2 = summarize(rec.finished(), appOrigin)
    late = { bytes: s2.bytes - s.bytes, requests: s2.requests - s.requests, urls: rec.finished().filter((r) => r.t1 && r.wall > settledAt).map((r) => `${r.type} ${r.url.split('?')[0]} ${r.bytes}`) }
  }
  const out = {
    late,
    url,
    settledMs: settledAt ? settledAt - t0 : null,
    fcpMs: Math.round(perf.fcp),
    lcpMs: Math.round(perf.lcp),
    longTaskMs: Math.round(perf.long),
    longTasks: perf.longN,
    ttfbMs: Math.round(nav.ttfb),
    heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(1),
    domNodes: m.Nodes,
    ...s,
  }
  return { page, out }
}

// each client signs in with its own device ids: a second sign-in on the same device id revokes the first token
const sessUser = await signIn('user', which)
const sessAdmin = await signIn('admin', which)
const browser = await launchEdge()
const results = []
const makeCtx = (admin) => {
  const sess = admin ? sessAdmin : sessUser
  return which === 'wholphin' ? signedInContext(browser, sess) : jfwebContext(browser, sess)
}
try {
  for (const pg of PAGES) {
    // one discarded pass so the server's own caches (image resizing, metadata) are warm for every measured run
    {
      const ctx = await makeCtx(pg.admin)
      const { page } = await measure(ctx, pg.url, new URL(BASE).origin)
      await page.screenshot({ path: path.join(OUT, 'shots', `${which}-${pg.key}.png`) }).catch(() => {})
      await ctx.close()
    }
    for (let i = 0; i < RUNS; i++) {
      const ctx = await makeCtx(pg.admin)
      const cold = await measure(ctx, pg.url, new URL(BASE).origin, i === 0 ? 12000 : 0)
      await cold.page.close()
      await sleep(300)
      const warm = await measure(ctx, pg.url, new URL(BASE).origin)
      await warm.page.close()
      await ctx.close()
      results.push({ page: pg.key, run: i, cold: cold.out, warm: warm.out })
      process.stdout.write(`${pg.key}#${i} cold ${cold.out.settledMs}ms ${(cold.out.bytes / 1024).toFixed(0)}KB ${cold.out.requests}req | warm ${warm.out.settledMs}ms ${(warm.out.bytes / 1024).toFixed(0)}KB\n`)
    }
  }
} finally {
  await browser.close()
}
const table = {}
for (const pg of PAGES) {
  const rs = results.filter((r) => r.page === pg.key)
  const agg = (mode, k) => stats(rs.map((r) => r[mode][k]))
  table[pg.key] = Object.fromEntries(
    ['cold', 'warm'].map((mode) => [
      mode,
      Object.fromEntries(['settledMs', 'fcpMs', 'lcpMs', 'bytes', 'requests', 'fromCache', 'longTaskMs', 'heapMB', 'domNodes', 'ttfbMs'].map((k) => [k, agg(mode, k)])),
    ]),
  )
  table[pg.key].sample = rs[0]
}
save(`load-${which}.json`, { which, runs: RUNS, when: new Date().toISOString(), results, table })
console.log('saved', path.join(OUT, `load-${which}.json`))
