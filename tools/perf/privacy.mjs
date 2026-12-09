// Storage and telemetry audit: signs in through the app's own login screen, walks the main pages and a few seconds of playback, then lists every host contacted (what and why), what Jellyfin receives, and every cookie, storage key, IndexedDB, cache and service worker the app left behind (values described, tokens never printed).
//   node tools/perf/privacy.mjs
import { APP, launchEdge, signIn, signedInContext, trafficRecorder, save, sleep, OUT } from './lib.mjs'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const ids = JSON.parse(readFileSync(path.join(OUT, 'ids.json'), 'utf8'))
const movies = ids.views.find((v) => v.name === 'Movies').id
const env = Object.fromEntries(
  readFileSync(path.join(OUT, '../../../.env.local'), 'utf8')
    .split(/\r?\n/)
    .map((l) => /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(l))
    .filter(Boolean)
    .map((m) => [m[1], m[2].replace(/^["']|["']$/g, '')]),
)
const SECRET = [env.TESTSRV_PASSWORD, env.TESTSRV_ADMIN_PASSWORD].filter(Boolean)
const redact = (s) => {
  let x = String(s ?? '')
  for (const v of SECRET) x = x.split(v).join('<password>')
  return x
    .replace(/(Token=")[^"]+"/gi, '$1<token>"')
    .replace(/([?&](api_key|ApiKey|X-Emby-Token)=)[^&]+/gi, '$1<token>')
    .replace(/[0-9a-f]{32}/gi, '<id>')
}
const pattern = (u) =>
  u.pathname
    .replace(/[0-9a-f]{32}|[0-9a-f-]{36}/gi, ':id')
    .replace(/\/\d+(?=\/|$)/g, '/:n')
    .replace(/\/[^/]+\.(js|css|woff2|ttf|wasm|png|svg|jpe?g|webp|json|webmanifest)$/i, '/*.$1')

const browser = await launchEdge()
const all = []
const sessionBodies = []
async function journey(ctx, steps, label) {
  const page = await ctx.newPage()
  const rec = await trafficRecorder(page)
  rec.cdp.on('Network.requestWillBeSent', (e) => {
    if (/\/Sessions\//.test(e.request.url) && e.request.postData) {
      try {
        const body = JSON.parse(e.request.postData)
        sessionBodies.push({ path: new URL(e.request.url).pathname, keys: Object.keys(body).sort(), sample: Object.fromEntries(Object.entries(body).filter(([k]) => ['PlayMethod', 'IsPaused', 'IsMuted', 'CanSeek', 'PlaybackRate', 'RepeatMode', 'PlayableMediaTypes', 'SupportedCommands', 'SupportsMediaControl'].includes(k))) })
      } catch {}
    }
  })
  for (const [name, fn] of steps) {
    await fn(page)
    await rec.quiet(1000, 20000)
    console.log(label, name, rec.finished().length)
  }
  for (const r of rec.all()) all.push({ ...r, journey: label })
  return { page, rec }
}

const result = { when: new Date().toISOString() }
// 1) a brand-new visitor: no storage at all, signs in through the login dialog
{
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  const { page, rec } = await journey(
    ctx,
    [
      ['start (signed out)', (p) => p.goto(APP + '/', { waitUntil: 'commit' })],
      [
        'sign in',
        async (p) => {
          await p.getByRole('button', { name: 'Add User' }).click({ timeout: 20000 })
          await p.getByRole('button', { name: 'Use username/password' }).click()
          await p.getByRole('textbox', { name: 'Username' }).fill(env.TESTSRV_USER)
          await p.getByRole('textbox', { name: 'Password' }).fill(env.TESTSRV_PASSWORD)
          await p.keyboard.press('Enter')
          await p.waitForURL((u) => u.pathname === '/', { timeout: 20000 })
          await p.locator('[data-shell]').waitFor()
        },
      ],
      ['home', () => sleep(2000)],
      ['library grid', (p) => p.goto(`${APP}/library/${movies}?tab=library`)],
      ['movie', (p) => p.goto(`${APP}/item/${ids.bbb[0].id}`)],
      ['series', (p) => p.goto(`${APP}/series/${ids.orbital[0].id}`)],
      ['search', (p) => p.goto(`${APP}/search?q=sintel`)],
      ['settings', (p) => p.goto(`${APP}/settings`)],
      [
        'play 6 s',
        async (p) => {
          await p.goto(`${APP}/play/${ids.zoo.find((z) => z.name === 'H.264 AAC Baseline').id}`)
          await p.waitForFunction(() => (document.querySelector('video')?.currentTime ?? 0) > 0.5, null, { timeout: 30000 })
          await sleep(6000)
        },
      ],
      ['back from player', async (p) => (await p.goBack(), await sleep(2500))],
    ],
    'user',
  )
  result.cookies = (await ctx.cookies()).map((c) => ({ name: c.name, domain: c.domain, path: c.path, httpOnly: c.httpOnly, expires: c.expires, valueLength: c.value.length }))
  result.storage = await page.evaluate(async () => {
    const ls = Object.keys(localStorage).map((k) => ({ key: k, bytes: (localStorage.getItem(k) ?? '').length, top: (() => { try { const v = JSON.parse(localStorage.getItem(k)); return v && typeof v === 'object' ? Object.keys(v.state ?? v).slice(0, 12) : typeof v } catch { return 'text' } })() }))
    const ss = Object.keys(sessionStorage).map((k) => ({ key: k, bytes: (sessionStorage.getItem(k) ?? '').length }))
    const idb = indexedDB.databases ? (await indexedDB.databases()).map((d) => ({ name: d.name, version: d.version })) : 'n/a'
    const cacheNames = 'caches' in self ? await caches.keys() : 'n/a'
    const sw = navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope) : 'n/a'
    const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null
    return { localStorage: ls, sessionStorage: ss, indexedDB: idb, caches: cacheNames, serviceWorkers: sw, usageBytes: est?.usage ?? null }
  })
  void rec
  await ctx.close()
}
// 2) the admin Overview (opens the admin live connection)
{
  const admin = await signIn('admin')
  const ctx = await signedInContext(browser, admin)
  const { rec } = await journey(ctx, [['admin overview', async (p) => (await p.goto(APP + '/admin'), await sleep(15000))]], 'admin')
  result.websockets = rec.ws.map((w) => ({ url: redact(w.url), framesSent: w.frames, bytesSent: w.bytes }))
  await ctx.close()
}
await browser.close()

// group every request by host and kind of path
const hosts = {}
for (const r of all) {
  if (r.url.startsWith('data:') || r.url.startsWith('blob:')) continue
  const u = new URL(r.url)
  const h = (hosts[u.host] ??= { requests: 0, bytes: 0, paths: {} })
  h.requests++
  h.bytes += r.bytes ?? 0
  const key = `${r.method} ${pattern(u)}`
  const p = (h.paths[key] ??= { n: 0, bytes: 0, type: r.type })
  p.n++
  p.bytes += r.bytes ?? 0
}
result.hosts = hosts
const jfReq = all.find((r) => r.url.includes(':8097/') && (r.headers?.Authorization || r.headers?.authorization))
result.jellyfinAuthHeader = jfReq ? redact(jfReq.headers.Authorization ?? jfReq.headers.authorization) : null
result.jellyfinHeaderNames = jfReq ? Object.keys(jfReq.headers) : null
result.imageAuth = all.filter((r) => r.type === 'Image' && r.url.includes(':8097/')).some((r) => /api_key|ApiKey/i.test(r.url))
result.sessionBodies = sessionBodies.map((b) => ({ ...b, sample: JSON.parse(redact(JSON.stringify(b.sample))) }))
result.largest = all
  .filter((r) => r.bytes && r.type !== 'Media')
  .sort((a, b) => b.bytes - a.bytes)
  .slice(0, 25)
  .map((r) => ({ kb: Math.round(r.bytes / 1024), type: r.type, url: redact(r.url).replace(/^https?:\/\/[^/]+/, '') }))
result.thirdParty =Object.keys(hosts).filter((h) => !/^(127\.0\.0\.1|localhost):(8093|8097)$/.test(h))
save('privacy.json', result)
console.log(JSON.stringify({ hosts: Object.fromEntries(Object.entries(hosts).map(([h, v]) => [h, { n: v.requests, kb: Math.round(v.bytes / 1024) }])), thirdParty: result.thirdParty, ws: result.websockets, cookies: result.cookies, storage: result.storage, auth: result.jellyfinAuthHeader }, null, 1))
