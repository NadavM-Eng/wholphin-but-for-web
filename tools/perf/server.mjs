// Server benchmark: CPU, memory and handles of the native production server at rest and under a burst of simulated cold page loads, plus a read-only look at another server process (e.g. the live one).
//   node tools/perf/server.mjs <perf-server-pid> [live-server-pid] [loads=100] [concurrency=10]
// A "cold page load" here = every request the browser made to the app's own server on a cold Home load
// (taken from shots/out/perf/load-wholphin.json), fetched without cache with gzip accepted, as a browser does.
import { APP, launchEdge, signIn, signedInContext, startSampler, trafficRecorder, save, stats, sleep, OUT } from './lib.mjs'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const [perfPid, livePid] = [Number(process.argv[2]), Number(process.argv[3] ?? 0)]
const LOADS = Number(process.argv[4] ?? 100)
const CONC = Number(process.argv[5] ?? 10)
if (!perfPid) throw new Error('usage: server.mjs <perf-server-pid> [live-server-pid]')

const load = JSON.parse(readFileSync(path.join(OUT, 'load-wholphin.json'), 'utf8'))
const origin = new URL(APP).origin
// the exact files a cold Home load takes from the app's own server, recorded once in headless Edge
const sess = await signIn('user')
const browser = await launchEdge()
const ctx = await signedInContext(browser, sess)
const page = await ctx.newPage()
const rec = await trafficRecorder(page)
await page.goto(APP + '/', { waitUntil: 'commit' })
await rec.quiet(1000, 20000)
const list = [...new Set(rec.finished().filter((r) => r.url.startsWith(origin)).map((r) => r.url.slice(origin.length)))]
await browser.close()
const homeOwnBytes = load.results.filter((r) => r.page === 'home').map((r) => r.cold.byWho.app)
console.log(`page = ${list.length} files from the app's own server (measured cold Home: ${(stats(homeOwnBytes).median / 1024).toFixed(0)} KB)`)

async function pageLoad() {
  const t0 = performance.now()
  let bytes = 0
  for (let i = 0; i < list.length; i += 6) {
    // six connections per host, like a browser
    const rs = await Promise.all(list.slice(i, i + 6).map((u) => fetch(origin + u, { headers: { 'Accept-Encoding': 'gzip', 'Cache-Control': 'no-cache' } }).then((r) => r.arrayBuffer())))
    for (const b of rs) bytes += b.byteLength
  }
  return { ms: performance.now() - t0, bytes }
}

const result = { when: new Date().toISOString(), files: list.length, loads: LOADS, concurrency: CONC }
const s1 = startSampler(perfPid, 'server-perf', 1000)
const s2 = livePid ? startSampler(livePid, 'server-live', 1000) : null
const t0 = Date.now()
const marks = { restStart: 0 }
await sleep(20000)
marks.burstStart = (Date.now() - t0) / 1000
const times = []
let done = 0
let bytes = 0
await Promise.all(
  Array.from({ length: CONC }, async () => {
    while (done < LOADS) {
      done++
      const r = await pageLoad()
      times.push(r.ms)
      bytes += r.bytes
    }
  }),
)
marks.burstEnd = (Date.now() - t0) / 1000
await sleep(20000)
marks.afterEnd = (Date.now() - t0) / 1000
const rows = await s1.stop()
const live = s2 ? await s2.stop() : []
const phase = (rs, a, b) => {
  const x = rs.filter((r) => r.t >= a + 1 && r.t <= b)
  return { cpu: stats(x.map((r) => r.cpu_cores)), ws: stats(x.map((r) => r.ws_mb)), priv: stats(x.map((r) => r.priv_mb)), handles: stats(x.map((r) => r.handles)), procs: stats(x.map((r) => r.procs)) }
}
result.perf = { rest: phase(rows, 0, marks.burstStart), burst: phase(rows, marks.burstStart, marks.burstEnd + 1), after: phase(rows, marks.burstEnd + 2, marks.afterEnd) }
result.live = livePid ? { rest: phase(live, 0, marks.afterEnd) } : null
result.burst = { seconds: +(marks.burstEnd - marks.burstStart).toFixed(1), pageMs: stats(times), mbSent: +(bytes / 1e6).toFixed(1), pagesPerSec: +(LOADS / (marks.burstEnd - marks.burstStart)).toFixed(1) }
save('server.json', result)
console.log(JSON.stringify(result, null, 1))
