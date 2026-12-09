// Browsing benchmark: CPU, GPU and memory of headless Edge (whole process tree) and the page's JS heap while the app rests, scrolls a grid, moves through Home rows, and browses for N minutes (leak check).
//   node tools/perf/browse.mjs [wholphin|jfweb] [minutes=10]
// Output: shots/out/perf/browse-<which>.json (+ raw/browse-<which>.csv from sample.ps1).
import { APP, TS, launchEdgeWithPid, processBreakdown, signIn, signedInContext, startSampler, trafficRecorder, save, stats, sleep, OUT } from './lib.mjs'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const which = process.argv[2] ?? 'wholphin'
const MINUTES = Number(process.argv[3] ?? 10)
const LEAK = Number(process.env.LEAK_CHECK ?? 0)
const ids = JSON.parse(readFileSync(path.join(OUT, 'ids.json'), 'utf8'))
const movies = ids.views.find((v) => v.name === 'Movies').id
const W = which === 'wholphin'
const BASE = W ? APP : TS.url
const U = W
  ? { home: '/', grid: `/library/${movies}?tab=library`, music: `/library/${ids.views.find((v) => v.name === 'Music').id}` }
  : { home: '/web/#/home', grid: `/web/#/movies?topParentId=${movies}&collectionType=movies`, music: `/web/#/music?topParentId=${ids.views.find((v) => v.name === 'Music').id}` }
const CARD = W ? 'a[data-card-surface]' : '.card a.cardImageContainer, .card button.cardImageContainer'

const sess = await signIn('user', which)
const { browser, pid } = await launchEdgeWithPid()
let ctx
if (W) ctx = await signedInContext(browser, sess)
else {
  ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  const creds = { Servers: [{ ManualAddress: TS.url, manualAddressOnly: true, Id: sess.serverInfo.Id, Name: sess.serverInfo.ServerName, AccessToken: sess.token, UserId: sess.user.Id, DateLastAccessed: Date.now(), LastConnectionMode: 2 }] }
  await ctx.addInitScript(({ creds, dev }) => { try { if (!localStorage.getItem('jellyfin_credentials')) { localStorage.setItem('jellyfin_credentials', JSON.stringify(creds)); localStorage.setItem('_deviceId2', dev) } } catch {} }, { creds, dev: sess.deviceId })
}
const page = await ctx.newPage()
const rec = await trafficRecorder(page)
const cdp = rec.cdp
await cdp.send('Performance.enable')
const metrics = async () => {
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
  return { heapMB: +(m.JSHeapUsedSize / 1048576).toFixed(2), heapTotalMB: +(m.JSHeapTotalSize / 1048576).toFixed(2), nodes: m.Nodes, listeners: m.JSEventListeners, documents: m.Documents, layouts: m.LayoutCount, recalcs: m.RecalcStyleCount }
}
const gcMetrics = async () => {
  await cdp.send('HeapProfiler.enable')
  await cdp.send('HeapProfiler.collectGarbage')
  await sleep(500)
  await cdp.send('HeapProfiler.collectGarbage')
  return metrics()
}

const sampler = startSampler(pid, `browse-${which}${LEAK ? "-leak" : ""}`)
const t0 = Date.now()
const phases = []
const heapSeries = []
const mark = (name) => phases.push({ name, start: (Date.now() - t0) / 1000 })
const heapTimer = setInterval(async () => {
  try {
    heapSeries.push({ t: (Date.now() - t0) / 1000, ...(await metrics()) })
  } catch {}
}, 5000)

async function goto(u) {
  await page.goto(BASE + u, { waitUntil: 'commit' })
  await rec.quiet(1000, 20000)
}
async function moveRows(seconds) {
  const end = Date.now() + seconds * 1000
  await page.locator(CARD).first().focus().catch(() => {})
  let i = 0
  while (Date.now() < end) {
    const key = i % 8 === 7 ? 'ArrowDown' : 'ArrowRight'
    await page.keyboard.press(key)
    i++
    await sleep(250)
  }
}
async function scrollPage(seconds) {
  const end = Date.now() + seconds * 1000
  await page.mouse.move(960, 600)
  let dir = 1
  let n = 0
  while (Date.now() < end) {
    await page.mouse.wheel(0, 240 * dir)
    await sleep(60)
    if (++n % 25 === 0) dir = -dir
  }
}
const result = { which, minutes: MINUTES, when: new Date().toISOString() }
// LEAK_CHECK=<seconds>: only the browsing loop, then that long idle on Home (past the 10-minute query cache) with
// a forced-GC heap reading every minute, then memory per browser process
try {
  if (!LEAK) {
  mark('load home')
  await goto(U.home)
  await sleep(2000)
  result.homeAfterLoad = await gcMetrics()
  mark('rest on home')
  await sleep(60000)
  result.homeAfterRest = await gcMetrics()
  mark('move through rows')
  await moveRows(40)
  mark('rest 2')
  await sleep(10000)
  mark('load grid')
  await goto(U.grid)
  mark('scroll grid')
  await scrollPage(40)
  mark('rest 3')
  await sleep(10000)
  }
  // N minutes of ordinary browsing inside the app (in-app navigation, no reloads): open cards, scroll, go back
  mark('browse loop')
  await goto(U.home)
  result.loopStart = await gcMetrics()
  const until = Date.now() + MINUTES * 60000
  let opened = 0
  let k = 0
  while (Date.now() < until) {
    const cards = page.locator(CARD)
    const n = await cards.count()
    if (n) {
      await moveRows(4)
      const pick = cards.nth((k * 7) % n)
      await pick.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {})
      await pick.click({ timeout: 3000 }).then(() => opened++).catch(() => {})
      await rec.quiet(800, 10000)
      await scrollPage(3)
      await page.goBack().catch(() => {})
      await rec.quiet(800, 10000)
    }
    k++
    if (k % 4 === 0) {
      // through the app's own links: library grid and back
      const link = W ? page.locator(`a[href^="/library/"]`).first() : null
      if (link && (await link.count())) await link.click().catch(() => {})
      else await page.evaluate((h) => (location.hash = h), U.grid.split('#')[1] ?? '').catch(() => {})
      await rec.quiet(800, 10000)
      await scrollPage(4)
      await page.goBack().catch(() => {})
      await rec.quiet(800, 10000)
    }
  }
  result.opened = opened
  mark('end loop')
  if (W) await page.locator('a[href="/"]').first().click().catch(() => goto(U.home))
  else await page.evaluate(() => (location.hash = '#/home'))
  await rec.quiet(1000, 15000)
  await sleep(3000)
  result.loopEnd = await gcMetrics()
  mark('rest after loop')
  if (LEAK) {
    result.idleGc = []
    const until2 = Date.now() + LEAK * 1000
    while (Date.now() < until2) {
      await sleep(60000)
      result.idleGc.push({ t: (Date.now() - t0) / 1000, ...(await gcMetrics()) })
      console.log('idle', JSON.stringify(result.idleGc.at(-1)))
    }
    result.processes = processBreakdown(pid)
    if (process.env.SNAPSHOT) {
      // a heap snapshot of the page after the idle part, for tools/perf/heapdiff.mjs
      const { createWriteStream, mkdirSync } = await import('node:fs')
      mkdirSync(`${OUT}/heap`, { recursive: true })
      const out = createWriteStream(`${OUT}/heap/browse-${which}-end.heapsnapshot`)
      const onChunk = (e) => out.write(e.chunk)
      cdp.on('HeapProfiler.addHeapSnapshotChunk', onChunk)
      await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
      cdp.off('HeapProfiler.addHeapSnapshotChunk', onChunk)
      await new Promise((r) => out.end(r))
    }
  } else await sleep(30000)
  result.afterRest = await gcMetrics()
  mark('done')
} finally {
  clearInterval(heapTimer)
  const rows = await sampler.stop()
  await browser.close()
  // phase statistics from the OS sampler; sampler's t is measured from its own start (about when t0 was taken)
  const ph = phases.map((p, i) => ({ ...p, end: phases[i + 1]?.start ?? Infinity }))
  result.phases = ph.map((p) => {
    const rs = rows.filter((r) => r.t >= p.start + 1 && r.t < p.end)
    const s = (k) => stats(rs.map((r) => r[k]))
    return { name: p.name, seconds: +((Math.min(p.end, rows.at(-1)?.t ?? 0) - p.start) || 0).toFixed(0), cpu: s('cpu_cores'), ws: s('ws_mb'), priv: s('priv_mb'), gpu3d: s('gpu_3d'), gpuded: s('gpu_ded_mb'), procs: s('procs'), handles: s('handles') }
  })
  result.heapSeries = heapSeries
  result.samples = rows.length
  result.requests = rec.finished().length
  result.bytes = rec.finished().reduce((a, r) => a + (r.bytes ?? 0), 0)
  save(`browse-${which}${LEAK ? '-leak' : ''}.json`, result)
  console.log(JSON.stringify({ phases: result.phases.map((p) => ({ n: p.name, s: p.seconds, cpu: p.cpu.median?.toFixed(3), cpuP90: p.cpu.p90?.toFixed(3), ws: p.ws.median, priv: p.priv.median, gpu: p.gpu3d.median })), a: result.homeAfterLoad, b: result.homeAfterRest, ls: result.loopStart, le: result.loopEnd, ar: result.afterRest, opened: result.opened }, null, 1))
}
