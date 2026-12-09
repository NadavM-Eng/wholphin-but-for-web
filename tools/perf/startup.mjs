// Start-up waterfall: a cold (or warm) load of one page in headless Edge, with optional network throttling, listing every request with its start, end, size and initiator, plus first paint, the page's first card and settle times.
//   node tools/perf/startup.mjs [page=/] [profile=none|lan|broadband|mobile] [runs=3] [warm]
// Output: shots/out/perf/startup-<profile>-<label>.json and a text waterfall on stdout (first run).
import { APP, launchEdge, signIn, signedInContext, save, stats, sleep } from './lib.mjs'

const PAGE = process.argv[2] ?? '/'
const PROFILE = process.argv[3] ?? 'none'
const RUNS = Number(process.argv[4] ?? 3)
const WARM = process.argv[5] === 'warm'
const LABEL = process.env.LABEL ?? 'now'
const BASE = process.env.PERF_APP_URL ?? APP
// latency in ms (added per request by Chromium), throughput in bytes/s
const PROFILES = {
  none: null,
  lan: { latency: 2, downloadThroughput: 100e6 / 8, uploadThroughput: 100e6 / 8 },
  broadband: { latency: 25, downloadThroughput: 50e6 / 8, uploadThroughput: 10e6 / 8 },
  mobile: { latency: 80, downloadThroughput: 10e6 / 8, uploadThroughput: 3e6 / 8 },
}
const net = PROFILES[PROFILE]

const OBSERVE = () => {
  const w = window
  w.__perf = { fcp: 0, lcp: 0, card: 0, long: 0 }
  new PerformanceObserver((l) => l.getEntries().forEach((e) => e.name === 'first-contentful-paint' && (w.__perf.fcp = e.startTime))).observe({ type: 'paint', buffered: true })
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.__perf.lcp = e.startTime))).observe({ type: 'largest-contentful-paint', buffered: true })
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.__perf.long += Math.max(0, e.duration - 50)))).observe({ type: 'longtask', buffered: true })
  // "useful": the first card picture of the page has loaded and is on screen
  const look = () => {
    const img = document.querySelector('[data-card-surface] img')
    if (img && img.complete && img.naturalWidth > 0 && !w.__perf.card) w.__perf.card = performance.now()
    if (!w.__perf.card) requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

const sess = await signIn('user', 'startup')
const browser = await launchEdge()
const runs = []
try {
  for (let i = 0; i < RUNS + (WARM ? 0 : 0); i++) {
    const ctx = await signedInContext(browser, sess, BASE)
    let page = await ctx.newPage()
    if (WARM) {
      // fill the cache once, then measure a fresh tab in the same profile
      await page.goto(BASE + PAGE, { waitUntil: 'networkidle' }).catch(() => {})
      // leave it the way a person does (pagehide fires; Playwright's close() skips the page's unload events)
      await page.goto('about:blank')
      await page.close()
      page = await ctx.newPage()
    }
    await page.addInitScript(OBSERVE)
    const cdp = await ctx.newCDPSession(page)
    await cdp.send('Network.enable')
    if (net) await cdp.send('Network.emulateNetworkConditions', { offline: false, ...net })
    const reqs = new Map()
    let t0 = 0
    cdp.on('Network.requestWillBeSent', (e) => {
      if (!t0) t0 = e.timestamp
      const init = e.initiator?.url || e.initiator?.stack?.callFrames?.[0]?.url || e.initiator?.type
      reqs.set(e.requestId, { url: e.request.url, method: e.request.method, type: e.type, start: (e.timestamp - t0) * 1000, init, prio: e.request.initialPriority })
    })
    cdp.on('Network.responseReceived', (e) => {
      const r = reqs.get(e.requestId)
      if (r) Object.assign(r, { status: e.response.status, cache: e.response.fromDiskCache || e.response.fromMemoryCache || e.response.fromServiceWorker, ttfb: (e.timestamp - t0) * 1000, proto: e.response.protocol })
    })
    cdp.on('Network.requestServedFromCache', (e) => {
      const r = reqs.get(e.requestId)
      if (r) r.cache = true
    })
    cdp.on('Network.loadingFinished', (e) => {
      const r = reqs.get(e.requestId)
      if (r) Object.assign(r, { end: (e.timestamp - t0) * 1000, bytes: e.encodedDataLength })
    })
    const wall0 = Date.now()
    await page.goto(BASE + PAGE, { waitUntil: 'commit' })
    // settled: no new request finished for 1.5 s (after the first card), or 30 s
    let last = Date.now()
    let n = 0
    while (Date.now() - wall0 < 30000) {
      const done = [...reqs.values()].filter((r) => r.end !== undefined).length
      if (done !== n) {
        n = done
        last = Date.now()
      }
      else if (Date.now() - last > 1500) break
      await sleep(100)
    }
    const perf = await page.evaluate(() => window.__perf)
    const list = [...reqs.values()].filter((r) => !r.url.startsWith('data:') && !r.url.startsWith('blob:')).sort((a, b) => a.start - b.start)
    const settled = Math.max(...list.map((r) => r.end ?? 0))
    runs.push({ perf, settled, list, bytes: list.reduce((a, r) => a + (r.bytes ?? 0), 0), count: list.length })
    if (i === 0) {
      console.log(`${PAGE} profile=${PROFILE} ${WARM ? 'warm' : 'cold'}: fcp ${perf.fcp.toFixed(0)} card ${perf.card.toFixed(0)} lcp ${perf.lcp.toFixed(0)} settled ${settled.toFixed(0)} ms, ${list.length} requests`)
      for (const r of list) {
        const u = new URL(r.url)
        const name = (u.port === '8097' ? 'JF ' : '') + u.pathname.replace(/[0-9a-f]{32}/g, ':id').slice(0, 58) + (u.port === '8097' && u.search ? '?…' : '')
        console.log(`${r.start.toFixed(0).padStart(6)} → ${(r.end ?? -1).toFixed(0).padStart(6)}  ${String(Math.round((r.bytes ?? 0) / 1024)).padStart(5)}K ${r.cache ? 'cache' : '     '} ${(r.type ?? '').padEnd(10)} ${name}`)
      }
    }
    await ctx.close()
  }
} finally {
  await browser.close()
}
const s = (k) => stats(runs.map((r) => r[k] ?? r.perf[k]))
const summary = { page: PAGE, profile: PROFILE, warm: WARM, label: LABEL, fcp: s('fcp'), card: s('card'), lcp: s('lcp'), settled: s('settled'), bytes: s('bytes'), count: s('count') }
console.log(JSON.stringify({ fcp: summary.fcp.median, card: summary.card.median, lcp: summary.lcp.median, settled: Math.round(summary.settled.median), kb: Math.round(summary.bytes.median / 1024), req: summary.count.median }))
save(`startup-${PROFILE}-${WARM ? 'warm' : 'cold'}-${LABEL}${PAGE === '/' ? '' : PAGE.replace(/\W+/g, '_')}.json`, { summary, runs })
