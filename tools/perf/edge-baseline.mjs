// Baseline of an empty headless Edge (one about:blank tab): CPU and memory of its process tree, to separate the browser's own cost from the app's.
//   node tools/perf/edge-baseline.mjs
import { launchEdgeWithPid, startSampler, save, stats, sleep } from './lib.mjs'

const { browser, pid } = await launchEdgeWithPid()
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
const page = await ctx.newPage()
await page.goto('about:blank')
await sleep(3000)
const s = startSampler(pid, 'edge-baseline')
await sleep(20000)
const rows = await s.stop()
await browser.close()
const r = rows.slice(1)
const out = { cpu: stats(r.map((x) => x.cpu_cores)).mean, priv: stats(r.map((x) => x.priv_mb)).median, ws: stats(r.map((x) => x.ws_mb)).median, procs: stats(r.map((x) => x.procs)).median, gpuded: stats(r.map((x) => x.gpu_ded_mb)).median }
save('edge-baseline.json', out)
console.log(out)
