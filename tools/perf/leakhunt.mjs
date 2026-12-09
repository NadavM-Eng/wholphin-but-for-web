// Leak hunt: opens one kind of page and goes Back, many times, with in-app navigation; after each round forces garbage collection and records JS heap, DOM nodes and event listeners, so the page kind that leaves parts behind shows as a steady per-round growth.
//   node tools/perf/leakhunt.mjs [rounds=8] [scenario,...]   scenarios: movie (same one) movies (a different one each round) series library search settings play
//   SNAPSHOT=1 also writes heap snapshots after round 1 and after the last round of each scenario (shots/out/perf/heap/).
import { APP, jf, launchEdge, signIn, signedInContext, trafficRecorder, save, sleep, OUT } from './lib.mjs'
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const ROUNDS = Number(process.argv[2] ?? 8)
const ids = JSON.parse(readFileSync(path.join(OUT, 'ids.json'), 'utf8'))
const movies = ids.views.find((v) => v.name === 'Movies').id
const ALL = {
  movie: `/item/${ids.bbb[0].id}`,
  series: `/series/${ids.orbital[0].id}`,
  library: `/library/${movies}?tab=library`,
  search: '/search?q=sintel',
  settings: '/settings',
  play: `/play/${ids.zoo.find((z) => z.name === 'H.264 AAC Baseline').id}`,
}
const which = (process.argv[3] ?? 'movie,series,library,search,settings').split(',')

const sess = await signIn('user', 'leakhunt')
// "movies": a different movie every round (the Movies library has 12)
const movieIds = (await jf(sess, `/Items?userId=${sess.user.Id}&parentId=${movies}&includeItemTypes=Movie&recursive=true`)).Items.map((i) => i.Id)
const browser = await launchEdge()
const results = {}
try {
  for (const sc of which) {
    // a fresh page per scenario, so each starts from the same clean Home
    const ctx = await signedInContext(browser, sess)
    const page = await ctx.newPage()
    // NO_NET=1: no network recording (CDP Network makes the page keep request data, which shows as heap growth)
    const rec = process.env.NO_NET ? null : await trafficRecorder(page)
    const cdp = rec?.cdp ?? (await ctx.newCDPSession(page))
    const quiet = (a, b) => (rec ? rec.quiet(a, b) : sleep(2500))
    await cdp.send('Performance.enable')
    await cdp.send('HeapProfiler.enable')
    const gc = async () => {
      for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage')
      await sleep(300)
      const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]))
      const dom = await cdp.send('Memory.getDOMCounters').catch(() => ({}))
      return { heapKB: Math.round(m.JSHeapUsedSize / 1024), nodes: m.Nodes, listeners: m.JSEventListeners, docs: m.Documents, domNodes: dom.nodes, domListeners: dom.jsEventListeners }
    }
    const snapshot = async (name) => {
      if (!process.env.SNAPSHOT) return
      mkdirSync(path.join(OUT, 'heap'), { recursive: true })
      const file = path.join(OUT, 'heap', `${sc}-${name}.heapsnapshot`)
      const out = createWriteStream(file)
      const onChunk = (e) => out.write(e.chunk)
      cdp.on('HeapProfiler.addHeapSnapshotChunk', onChunk)
      await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false })
      cdp.off('HeapProfiler.addHeapSnapshotChunk', onChunk)
      await new Promise((r) => out.end(r))
    }
    await page.goto(APP + '/', { waitUntil: 'commit' })
    await quiet(1000, 20000)
    await sleep(1500)
    const rows = [{ round: 0, ...(await gc()) }]
    for (let r = 1; r <= ROUNDS; r++) {
      const target = sc === 'movies' ? `/item/${movieIds[(r - 1) % movieIds.length]}` : ALL[sc]
      // in-app navigation the way a link does it (the router listens to popstate), then the browser's Back
      await page.evaluate((to) => {
        history.pushState(history.state, '', to)
        dispatchEvent(new PopStateEvent('popstate', { state: history.state }))
      }, target)
      await quiet(800, 15000)
      await sleep(sc === 'play' ? 3000 : 1200)
      const there = new URL(page.url()).pathname
      await page.goBack()
      await quiet(800, 15000)
      await sleep(1200)
      rows.push({ round: r, at: there, back: new URL(page.url()).pathname, ...(await gc()) })
      if (r === 1) await snapshot('r1')
    }
    await snapshot(`r${ROUNDS}`)
    const a = rows[1]
    const z = rows.at(-1)
    const n = ROUNDS - 1
    results[sc] = {
      rows,
      perRound: { heapKB: Math.round((z.heapKB - a.heapKB) / n), nodes: Math.round((z.nodes - a.nodes) / n), listeners: Math.round((z.listeners - a.listeners) / n) },
      firstRound: { heapKB: a.heapKB - rows[0].heapKB, nodes: a.nodes - rows[0].nodes, listeners: a.listeners - rows[0].listeners },
    }
    console.log(sc, 'first round', JSON.stringify(results[sc].firstRound), 'then per round', JSON.stringify(results[sc].perRound), 'pages', rows.slice(1, 3).map((x) => x.at + '->' + x.back).join(' '))
    await ctx.close()
  }
} finally {
  await browser.close()
}
save(`leakhunt-${Date.now()}.json`, results)
