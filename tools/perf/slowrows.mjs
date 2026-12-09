// Home on a slow server: records every 250 ms what Home shows (loading spinner, rows with cards, the first row's title) while some row requests take seconds (use with tools/perf/wanproxy.mjs and PERF_SLOW).
//   node tools/perf/slowrows.mjs [label] [seconds=9]
import { APP, launchEdge, signIn, signedInContext, save, sleep, OUT } from './lib.mjs'
import path from 'node:path'

const LABEL = process.argv[2] ?? 'now'
const SECONDS = Number(process.argv[3] ?? 9)
const BASE = process.env.PERF_APP_URL ?? APP
const sess = await signIn('user', 'slowrows')
const browser = await launchEdge()
const ctx = await signedInContext(browser, sess, BASE)
const page = await ctx.newPage()
const t0 = Date.now()
await page.goto(BASE + '/', { waitUntil: 'commit' })
const timeline = []
let shot = 0
while (Date.now() - t0 < SECONDS * 1000) {
  const at = Date.now() - t0
  const s = await page
    .evaluate(() => {
      const rows = [...document.querySelectorAll('[data-home-row]')].filter((r) => r.getBoundingClientRect().height > 0)
      const withCards = rows.filter((r) => r.querySelector('[data-card-surface] img'))
      return {
        shell: !!document.querySelector('[data-shell]'),
        busy: !!document.querySelector('[data-page-root] [aria-busy="true"]'),
        rows: rows.length,
        rowsWithPictures: withCards.length,
        firstRow: rows[0]?.querySelector('h2')?.textContent ?? null,
        focused: document.activeElement?.closest('[data-home-pos]')?.getAttribute('data-home-pos') ?? null,
      }
    })
    .catch(() => null)
  if (s) timeline.push({ at, ...s })
  if ([1500, 3000, 7500].some((t) => at >= t && shot < [1500, 3000, 7500].indexOf(t) + 1)) {
    shot++
    await page.screenshot({ path: path.join(OUT, 'shots', `slowrows-${LABEL}-${shot}.png`) })
  }
  await sleep(250)
}
await browser.close()
// a compact view: only the moments something changed
let last = ''
for (const e of timeline) {
  const k = JSON.stringify({ ...e, at: 0 })
  if (k !== last) console.log(String(e.at).padStart(5), 'ms', JSON.stringify({ ...e, at: undefined }))
  last = k
}
save(`slowrows-${LABEL}.json`, timeline)
