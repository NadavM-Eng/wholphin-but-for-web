// Builds the performance report page (shots/out/perf/report.html) from the JSON results of the other perf scripts.
//   node tools/perf/report.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { OUT, readCsv } from './lib.mjs'

const J = (f) => (existsSync(path.join(OUT, f)) ? JSON.parse(readFileSync(path.join(OUT, f), 'utf8')) : null)
const W = J('load-wholphin.json')
const F = J('load-jfweb.json')
const B = J('browse-wholphin.json')
const BF = J('browse-jfweb.json')
const L = J('browse-wholphin-leak.json')
const P = J('playback.json')
const S = J('server.json')
const PR = J('privacy.json')
const E = J('edge-baseline.json')
const meta = J('meta.json') ?? {}
// leak hunt (tools/perf/leakhunt.mjs, NO_NET=1, 6 visits per page kind): the live release as built vs the same build with the fix
// preferred: two real builds of the same commit, without and with the fix (tools/perf/build-variant.ps1)
const LB = J('ab-leakhunt-18980a3-before.json') ?? J('leakhunt-final-71f90a3.json')
const LA = J('ab-leakhunt-18980a3-after.json') ?? J('leakhunt-final-71f90a3-weakref.json')
const BB = J('ab-browse-18980a3-before.json')
const BA = J('ab-browse-18980a3-after.json')

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const kb = (b) => (b >= 1024 * 1024 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`)
const ms = (x) => (x >= 1000 ? `${(x / 1000).toFixed(2)} s` : `${Math.round(x)} ms`)
const cores = (x) => (x == null ? '–' : x < 0.01 ? '≈ 0' : x.toFixed(2))
const pct = (x) => (x == null ? '–' : `${((x / 32) * 100).toFixed(x / 32 < 0.01 ? 2 : 1)} %`)
const mb = (x) => (x == null ? '–' : x >= 1000 ? `${(x / 1024).toFixed(2)} GB` : `${Math.round(x)} MB`)
const PAGES = [
  ['home', 'Home'],
  ['library', 'Library grid (Movies)'],
  ['movie', 'A movie'],
  ['series', 'A series overview'],
  ['search', 'Search results'],
  ['admin', 'Admin Overview'],
]

// ---------- loading table
const loadRows = PAGES.map(([k, name]) => {
  const w = W.table[k]
  const f = F?.table[k]
  return `<tr><th scope="row">${name}</th>
    <td>${ms(w.cold.fcpMs.median)}</td><td>${ms(w.cold.settledMs.median)}</td><td>${kb(w.cold.bytes.median)}</td><td>${w.cold.requests.median}</td>
    <td>${ms(w.warm.settledMs.median)}</td><td>${kb(w.warm.bytes.median)}</td>
    <td class="cmp">${f ? ms(f.cold.settledMs.median) : '–'}</td><td class="cmp">${f ? kb(f.cold.bytes.median) : '–'}</td><td class="cmp">${f ? ms(f.warm.settledMs.median) : '–'}</td></tr>`
}).join('')
const spread = PAGES.map(([k]) => W.table[k].cold.settledMs).reduce((a, s) => Math.max(a, s.max - s.min), 0)

// ---------- download bar chart (cold, per page, both apps)
const maxBytes = Math.max(...PAGES.flatMap(([k]) => [W.table[k].cold.bytes.median, F?.table[k]?.cold.bytes.median ?? 0]))
const bars = PAGES.map(([k, name]) => {
  const w = W.table[k].cold
  const f = F?.table[k]?.cold
  const app = W.table[k].sample.cold.byWho.app
  const jfi = W.table[k].sample.cold.byWho.jellyfin
  return `<div class="bar-group"><div class="bar-label">${name}</div>
  <div class="bar-line"><div class="bar w-app" style="width:${((app / maxBytes) * 100).toFixed(1)}%" title="app code"></div><div class="bar w-img" style="width:${((jfi / maxBytes) * 100).toFixed(1)}%" title="from Jellyfin"></div><span class="bar-val">${kb(w.bytes.median)}</span></div>
  ${f ? `<div class="bar-line"><div class="bar j" style="width:${((f.bytes.median / maxBytes) * 100).toFixed(1)}%"></div><span class="bar-val">${kb(f.bytes.median)}</span></div>` : ''}</div>`
}).join('')

// ---------- page weight details (Wholphin vs jellyfin-web, Home cold)
const kinds = (t) => t.sample.cold.byKind
const wk = kinds(W.table.home)
const fk = F ? kinds(F.table.home) : {}
const lateF = F?.table.home.sample.cold.late

// ---------- browsing
const phaseName = { 'rest on home': 'Resting on Home (1 min, nothing touched)', 'move through rows': 'Moving through Home rows with the arrow keys', 'scroll grid': 'Scrolling the Movies grid with the mouse wheel', 'browse loop': `Ten minutes of ordinary browsing (opened ${B?.opened ?? '–'} pages)`, 'rest after loop': 'Resting on Home after the browsing' }
const phaseRows = (B?.phases ?? [])
  .filter((p) => phaseName[p.name])
  .map((p) => {
    const f = BF?.phases.find((q) => q.name === p.name && ['rest on home', 'scroll grid'].includes(p.name))
    return `<tr><th scope="row">${phaseName[p.name]}</th><td>${cores(p.cpu.mean)}</td><td>${pct(p.cpu.mean)}</td><td>${cores(p.cpu.max)}</td><td>${mb(p.priv.median)}</td><td>${p.gpu3d.mean.toFixed(1)} %</td><td>${mb(p.gpuded.median)}</td>
    <td class="cmp">${f ? cores(f.cpu.mean) : '–'}</td><td class="cmp">${f ? mb(f.priv.median) : '–'}</td><td class="cmp">${f ? f.gpu3d.mean.toFixed(1) + ' %' : '–'}</td></tr>`
  })
  .join('')

// CPU + memory timeline (SVG polyline data, drawn client-side at real size)
// the per-second trace kept on disk is the leak run's (browsing, then a long idle); the first run's trace was overwritten
const csvFile = ['browse-wholphin-leak.csv', 'browse-wholphin.csv'].map((f) => path.join(OUT, 'raw', f)).find((f) => existsSync(f))
const csv = csvFile ? readCsv(csvFile) : []
const timeline = csv.map((r) => [r.t, r.cpu_cores, r.priv_mb])
const RUN = L ?? B
const LEAKNAME = { 'browse loop': `browsing (${L?.minutes ?? ''} min)`, 'end loop': 'back to Home', 'rest after loop': 'idle on Home', done: 'done' }
const bands = (RUN?.phases ?? []).filter((p) => p.name !== 'done').map((p) => [p.start, Number.isFinite(p.end) ? p.end : (csv.at(-1)?.t ?? 0), LEAKNAME[p.name] ?? p.name])

// heap
const heap = (RUN?.heapSeries ?? []).map((h) => [h.t, h.heapMB])
const leakIdle = L?.idleGc ?? []
const procs = L?.processes ?? null

// ---------- playback
const play = (P?.results ?? []).filter((r) => r.key !== 'server-idle')
const idle = (P?.results ?? []).find((r) => r.key === 'server-idle')
const playRows = play
  .map((r) => {
    const b = r.browser
    const t = r.server?.[0]?.transcoding
    return `<tr><th scope="row">${esc(r.title)}</th><td>${r.server?.[0]?.playMethod === 'Transcode' ? 'Transcode' : 'Direct play'}</td><td>${ms(r.startMs)}</td>
    <td>${cores(b.cpu_cores.mean)}</td><td>${b.gpu_vdec.mean.toFixed(1)} % / ${b.gpu_3d.mean.toFixed(1)} %</td><td>${mb(b.priv_mb.median)}</td><td>${r.video.frames} / ${r.video.dropped}</td><td>${r.netMbit} Mbit/s</td>
    <td>${(r.docker.cpu.mean / 100).toFixed(2)} (peak ${(r.docker.cpu.max / 100).toFixed(2)})${t ? `<br><small>converting at ${t.Framerate} fps in software</small>` : ''}</td></tr>`
  })
  .join('')

// ---------- server
const sp = S?.perf
const serverRows = S
  ? [
      ['This release, at rest', sp.rest],
      [`This release, burst of ${S.loads} cold page loads (${S.burst.pagesPerSec}/s)`, sp.burst],
      ['This release, 20 s after the burst', sp.after],
      ['Production instance, at rest, read only', S.live?.rest],
    ]
      .map(([n, p]) => `<tr><th scope="row">${n}</th><td>${cores(p.cpu.mean)}</td><td>${cores(p.cpu.max)}</td><td>${mb(p.ws.median)}</td><td>${mb(p.priv.median)}</td><td>${p.handles.median}</td></tr>`)
      .join('')
  : ''
const cpuPerLoad = S ? ((sp.burst.cpu.mean * S.burst.seconds) / S.loads) * 1000 : null

// ---------- privacy
const STORAGE = [
  ['Cookies', '–', 'None. (With Discover/Seerr switched on, one: Seerr\'s own sign-in cookie, kept for this site only under /seerr-proxy. Not active in this test; read from the code.)'],
  ['Local storage', 'wholphin.session.v1', 'Saved servers and users: server address and name, user id and name, the Jellyfin access token, which user was last signed in. The token is the sign-in key; anyone with it can act as that user.'],
  ['Local storage', 'wholphin.deviceId', 'A random id for this browser, made on first visit. Jellyfin uses it to list the device and to replace an old sign-in from the same browser.'],
  ['Local storage (when used)', 'wholphin.prefs.app.v1, wholphin.prefs.user.v1.&lt;server:user&gt;', 'Settings you changed (only changed ones are written).'],
  ['Local storage (when used)', 'wholphin.playbackChoices.v1.…, wholphin.player.volume.v1', 'Audio and subtitle track chosen per item; player volume and mute.'],
  ['Local storage (when used)', 'home_settings, navPins, libraryDisplay, collectionSort/Filter/ViewOptions, rememberedTab, suggestions, photos.display/effects, admin.quickActions', 'Layout choices: Home rows, pinned sidebar items, grid view and sort per library, last tab, cached suggestion ids, photo viewer options, admin shortcuts.'],
  ['Local storage (when used)', 'wholphin.seerr.links.v1', 'Which Seerr account goes with which Jellyfin user (no password).'],
  ['Session storage (this tab only)', 'scroll / focus / page stack / Home entry keys, react-router-scroll-positions', 'Where you were on each page, for the Back button. Gone when the tab closes.'],
  ['Session storage (when used)', 'wholphin.seerr.apikeys.v1', 'A Seerr API key if you sign in to Seerr with one; this tab only, on purpose.'],
  ['IndexedDB', '–', 'None.'],
  ['Cache storage', '–', 'None. (Settings has a "clear cache" tool that would empty it; nothing puts anything there.)'],
  ['Service worker', '–', 'None: the app does not work offline and runs nothing in the background after the tab closes.'],
]
const storageRows = STORAGE.map(([w, k, d]) => `<tr><td>${w}</td><td><code>${k}</code></td><td>${d}</td></tr>`).join('')
const hostOf = (h) => (h.endsWith(':8093') ? 'The app\'s own server (port 8093 here)' : h.endsWith(':8097') ? 'Jellyfin (the test server)' : h)
const hostRows = PR
  ? Object.entries(PR.hosts)
      .map(([h, v]) => {
        const opts = Object.entries(v.paths).filter(([p]) => p.startsWith('OPTIONS')).reduce((a, [, x]) => a + x.n, 0)
        const why = h.endsWith(':8093')
          ? 'The app itself: page, scripts, styles, fonts, icons, /config.json. Nothing about you is sent; only ordinary file requests.'
          : `Everything you see and do: libraries, pictures, search, sign-in, playback, the admin pages (live updates over one WebSocket). ${opts} of these ${v.requests} were the browser's own permission checks (CORS "preflight") before an API call.`
        return `<tr><td>${hostOf(h)}</td><td>${v.requests}</td><td>${kb(v.bytes)}</td><td>${why}</td></tr>`
      })
      .join('')
  : ''

const DATA = JSON.stringify({ timeline, bands, heap, leakIdle: leakIdle.map((x) => [x.t, x.heapMB]) })

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wholphin Web performance</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,600&display=swap" rel="stylesheet">
<style>
/* VOICE: a newspaper graphics desk's benchmark page: the finding first, numbers in calm tables, each with one plain line.
   IDEA: a test-bench report card: figures, then what they mean, then what to do.
   PICTURE: the download comparison bars and the ten-minute CPU and memory trace.
   COLOUR and TYPE: white, ink, one red for Wholphin, slate for the official client; Source Serif 4 titles, Inter text.
   LAYOUT: headline and key figures, then one band per question; tables scroll sideways on phones. */
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#10191e);--ink:light-dark(#121212,#e9eef0);--mute:light-dark(#5b6670,#9fb0ba);--rule:light-dark(#d7dee2,#2a3a43);--panel:light-dark(#e3ecf0,#17252c);--red:light-dark(#e3120b,#ff5a4e);--red2:light-dark(#f3a29d,#8a3a35);--slate:light-dark(#2e6f8e,#7fb6d2)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,sans-serif;overflow-x:clip}
.band{padding:clamp(28px,4vw,56px) max(5vw,16px);max-width:1240px;margin:0 auto}
.band+.band{border-top:1px solid var(--rule)}
.tab{display:inline-block;background:var(--red);color:#fff;font-weight:600;font-size:13px;padding:4px 10px;margin-bottom:14px}
h1,h2{font-family:'Source Serif 4',Georgia,serif;font-weight:600;line-height:1.08;text-wrap:balance;margin:0 0 12px}
h1{font-size:clamp(30px,4.2vw,48px)}h2{font-size:clamp(24px,2.6vw,32px)}
h3{font-size:17px;margin:26px 0 8px}
p{max-width:72ch;margin:0 0 12px}.mute{color:var(--mute)}small{color:var(--mute);font-size:13px}
.lede{font-size:18px;max-width:70ch}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:0;margin-top:24px;border-top:2px solid var(--ink)}
.kpi{padding:14px 16px 16px 0;border-bottom:1px solid var(--rule)}
.kpi b{display:block;font-family:'Source Serif 4',Georgia,serif;font-size:clamp(26px,3vw,34px);line-height:1.1;font-weight:600;white-space:nowrap}
.kpi span{font-size:14px;color:var(--mute)}
.scroll{overflow-x:auto;margin:10px 0 6px}
table{border-collapse:collapse;width:100%;font-size:14px}
th,td{padding:8px 10px;border-bottom:1px solid var(--rule);text-align:right;vertical-align:top;white-space:nowrap}
th[scope=row],td:first-child{text-align:left;white-space:normal}
thead th{font-weight:600;font-size:13px;color:var(--mute);border-bottom:2px solid var(--ink);vertical-align:bottom;white-space:normal}
td.cmp,th.cmp{color:var(--slate)}
.wide td{white-space:normal;text-align:left}
.play td:last-child{white-space:normal;min-width:150px}
code{font-size:13px;overflow-wrap:anywhere}
.means{background:var(--panel);padding:12px 16px;margin:8px 0 0;max-width:none}
.means b{font-weight:600}
.bars{margin:16px 0 6px}
.bar-group{display:grid;grid-template-columns:minmax(120px,190px) minmax(0,1fr);gap:4px 12px;align-items:center;margin-bottom:10px}
.bar-label{grid-row:span 2;font-size:14px}
.bar-line{display:flex;align-items:center;gap:6px;height:16px}
.bar{height:14px}.w-app{background:var(--red)}.w-img{background:var(--red2)}.j{background:var(--slate)}
.bar-val{font-size:13px;color:var(--mute);white-space:nowrap}
.legend{display:flex;flex-wrap:wrap;gap:16px;font-size:13px;color:var(--mute)}
.legend i{display:inline-block;width:12px;height:12px;margin-right:6px;vertical-align:-1px}
.fig{position:relative;min-height:300px;margin:12px 0}.fig>svg{position:absolute;inset:0;width:100%;height:100%}
.tip{position:absolute;pointer-events:none;background:var(--bg);border:1px solid var(--rule);padding:4px 8px;font-size:12px;display:none;white-space:nowrap}
ol.costs{padding-left:22px;max-width:80ch}ol.costs li{margin-bottom:14px}
details{margin-top:12px}summary{cursor:pointer;font-weight:600}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:24px}
@media(max-width:600px){table{font-size:13px}th,td{padding:6px 6px}.bar-group{grid-template-columns:1fr}.bar-label{grid-row:auto}}
</style></head><body>

<section class="band">
<div class="tab">Performance baseline · ${esc(meta.date ?? '')} · release ${esc(meta.commit ?? '')}</div>
<h1>Wholphin Web is light: pages are ready in under a second, an open tab costs almost no CPU, and nothing goes to anyone but your own servers</h1>
<p class="lede">Measured on the development machine in a hidden Edge window against the throwaway test Jellyfin, with the official Jellyfin web client measured the same way for comparison. Every number below is the median of repeated runs unless it says otherwise.</p>
<div class="kpis">
<div class="kpi"><b>${ms(W.table.home.cold.settledMs.median)}</b><span>first visit to Home, fully loaded (${kb(W.table.home.cold.bytes.median)})</span></div>
<div class="kpi"><b>${kb(W.table.home.warm.bytes.median)}</b><span>to reopen Home later (the rest comes from the browser's cache)</span></div>
<div class="kpi"><b>${pct(B.phases.find((p) => p.name === 'browse loop').cpu.mean)}</b><span>of the CPU while browsing for ten minutes; about 0 when idle</span></div>
<div class="kpi"><b>0</b><span>third parties contacted: no analytics, ads, CDNs, error reporting or fonts from elsewhere</span></div>
</div>
</section>

<section class="band" id="machine">
<h2>The test machine</h2>
<div class="scroll"><table class="wide"><tbody>
<tr><td>Processor</td><td>A 32-thread desktop processor. "1 core" in this report = one of those 32 threads fully busy, so 1 core = about 3 % of the whole processor.</td></tr>
<tr><td>Graphics</td><td>A discrete graphics card, plus the processor's built-in graphics. The hidden test browser used the discrete card, including its video decoder.</td></tr>
<tr><td>Memory</td><td>32 GB (DDR5-6000)</td></tr>
<tr><td>System</td><td>Windows 11 Pro (build 26300), NVMe SSD</td></tr>
<tr><td>Browser</td><td>Microsoft Edge 158 (headless, muted, 1920 × 1080). Chrome 158 is installed too; Edge and Chrome share the same engine.</td></tr>
<tr><td>Server software</td><td>Node.js 24.22. The app's server ran the live site's own release (${esc(meta.commit ?? '')}) on a side port, pointed at the test Jellyfin 10.11.11 (in Docker, limited to 3 cores, software video encoding).</td></tr>
<tr><td>Other load</td><td>The machine was in normal use by other work while this ran (about 2 % CPU busy at the start). Results varied little between runs (page-load times within ${ms(spread)} of each other).</td></tr>
</tbody></table></div>
<p class="means"><b>What this means:</b> this is a fast desktop. A modest laptop will take longer and use a larger share of its CPU, but the comparisons and the "what it sends where" answers stay the same.</p>
</section>

<section class="band" id="loading">
<h2>Loading: every page is ready in under a second, with half the download of the official client</h2>
<div class="scroll"><table>
<thead><tr><th></th><th colspan="4">Wholphin Web, first visit (empty cache)</th><th colspan="2">Wholphin Web, return visit</th><th colspan="3" class="cmp">Official Jellyfin web client</th></tr>
<tr><th>Page</th><th>Something on screen</th><th>Fully loaded</th><th>Downloaded</th><th>Requests</th><th>Fully loaded</th><th>Downloaded</th><th class="cmp">First visit, loaded</th><th class="cmp">First visit, download</th><th class="cmp">Return visit, loaded</th></tr></thead>
<tbody>${loadRows}</tbody></table></div>
<small>5 cold + 5 warm loads per page, after one warm-up load. "Fully loaded" = the last network answer before a second of silence. "Something on screen" = the browser's first paint with content. Download = bytes on the wire, compressed, headers included.</small>
<p class="means"><b>What this means:</b> on a first visit every page shows something in about 0.15 s and is complete in 0.25 to 0.9 s. Home is the slowest on purpose: like the TV app it waits half a second before it fetches the big background picture, and that picture then fades in (the browser counts that fade, so its "largest picture" mark lands at about ${ms(W.table.home.cold.lcpMs.median)}). Return visits download almost nothing (${kb(W.table.home.warm.bytes.median)} for Home) because the app's files are cached for a year and only change with a new release. The official client finishes similar pages in about the same time but downloads 1.6 to 4 times as much, and on every fresh start it also runs a ${lateF ? kb(lateF.bytes) : '5.5 MB'} network speed test against the server a few seconds after the page appears (not counted in the table).</p>

<h3>Download per page, first visit</h3>
<div class="legend"><span><i style="background:var(--red)"></i>Wholphin Web: the app itself</span><span><i style="background:var(--red2)"></i>Wholphin Web: pictures and data from Jellyfin</span><span><i style="background:var(--slate)"></i>Official Jellyfin web client (all from Jellyfin)</span></div>
<div class="bars">${bars}</div>
<div class="grid2">
<div><h3>What a first visit to Home is made of</h3><div class="scroll"><table><thead><tr><th>Kind</th><th>Wholphin Web</th><th class="cmp">Official client</th></tr></thead><tbody>
${['Script', 'Stylesheet', 'Font', 'Image', 'XHR', 'Fetch']
  .map((k) => `<tr><th scope="row">${{ Script: 'Program code (JavaScript)', Stylesheet: 'Styles', Font: 'Fonts', Image: 'Pictures', XHR: 'Data (API calls)', Fetch: 'Data (other)' }[k]}</th><td>${kb(wk[k] ?? 0)}</td><td class="cmp">${kb(fk[k] ?? 0)}</td></tr>`)
  .join('')}
</tbody></table></div><p class="mute">Wholphin downloads more picture bytes on Home: its big background picture, fetched twice (see the recommendations).</p></div>
<div><h3>Inside the page after loading (Home)</h3><div class="scroll"><table><thead><tr><th></th><th>Wholphin Web</th><th class="cmp">Official client</th></tr></thead><tbody>
<tr><th scope="row">JavaScript memory (heap)</th><td>${W.table.home.cold.heapMB.median} MB</td><td class="cmp">${F.table.home.cold.heapMB.median} MB</td></tr>
<tr><th scope="row">Page elements (DOM nodes)</th><td>${W.table.home.cold.domNodes.median}</td><td class="cmp">${F.table.home.cold.domNodes.median}</td></tr>
<tr><th scope="row">Main-thread stalls over 50 ms</th><td>${W.table.home.cold.longTaskMs.median} ms</td><td class="cmp">${F.table.home.cold.longTaskMs.median} ms</td></tr>
</tbody></table></div>
<p class="mute">No stalls means the page never freezes while it loads: clicks and keys answer at once.</p></div>
</div>
</section>

<section class="band" id="browsing">
<h2>Browsing: half a core while you scroll, nothing at rest; memory grows while you browse, mostly in Edge's picture cache</h2>
<div class="scroll"><table>
<thead><tr><th></th><th colspan="6">Wholphin Web (whole browser: all its processes)</th><th colspan="3" class="cmp">Official client</th></tr>
<tr><th>What the browser was doing</th><th>CPU, cores (average)</th><th>Share of this CPU</th><th>CPU peak, cores</th><th>Memory (private)</th><th>Graphics card busy</th><th>Graphics memory</th><th class="cmp">CPU, cores</th><th class="cmp">Memory</th><th class="cmp">Graphics busy</th></tr></thead>
<tbody>${phaseRows}</tbody></table></div>
<small>One sample a second from Windows (the same numbers as Task Manager), summed over every process of the test browser. Memory = private bytes. Official client: measured for rest and grid scrolling only.${BF ? '' : ''}</small>
<div class="fig" id="cpufig"><svg role="img" aria-label="CPU and memory of the browser over the browsing test"></svg><div class="tip"></div></div>
<div class="legend"><span><i style="background:var(--red)"></i>CPU (cores)</span><span><i style="background:var(--slate)"></i>Memory of the whole browser (GB)</span><span><i style="background:var(--panel);border:1px solid var(--rule)"></i>shaded: browsing; then idle on Home</span></div>
<small>Trace of the second, leak-check run: ${L?.minutes ?? ''} minutes of browsing, then ${Math.round((L?.idleGc?.length ?? 0))} minutes idle on Home. Point at the chart for values.</small>
<p class="means"><b>What this means:</b> at rest the app uses no measurable CPU, so an open tab costs nothing. Scrolling or browsing uses about half of one core (about ${pct(0.45)} of this processor): smooth, and lighter than a video call. The graphics card is barely touched (a few percent). Memory is the one number that grows: the whole browser starts at about ${mb(B.phases.find((p) => p.name === 'rest on home').priv.median)} with the app open (an empty Edge window takes about ${E ? mb(E.priv) : '–'} of that on its own) and reaches about ${mb(B.phases.find((p) => p.name === 'browse loop').priv.max)} after ten minutes of opening pages, mostly the browser's own picture cache; the app's own JavaScript memory goes from ${B.loopStart.heapMB} MB to ${B.loopEnd.heapMB} MB.</p>
<h3>Leak check: the app's JavaScript memory over time</h3>
<div class="fig" id="heapfig" style="min-height:240px"><svg role="img" aria-label="JavaScript heap during browsing and idle"></svg><div class="tip"></div></div>
<small>Second run (${L?.opened ?? ''} pages in ${L?.minutes ?? ''} minutes, then idle). Line: the app's JavaScript memory every 5 seconds, including garbage not yet cleaned up (the spikes). Dots: after a forced clean-up (garbage collection) once a minute while idle.</small>
<p class="means" id="leaknote"><b>What this means:</b> ${L ? leakVerdict() : 'the long idle check is still to be run.'}</p>
${LB && LA ? `<h3>Found: what kept old pages alive, and the fix</h3>
<p>Two small pieces of the app remember "the element that last had focus", for keyboard navigation. After Back, each kept pointing at an element of the page just left (usually its Play button), and through that one element the whole old page stayed in memory: its elements, its event handlers and its pictures. They are <code>lastContentFocus</code> in <code>src/app/shell/shellFocus.ts</code> and <code>leftToNothing</code> in <code>src/features/common/hoverIntent.ts</code>; both are needed. The fix makes both "weak" references, which the browser may let go once the element is gone; the app only ever used them while the element was still on screen, so nothing changes for the user. Measured on two builds of the same commit, without and with the fix:</p>
<div class="scroll"><table><thead><tr><th>Page opened, then Back to Home</th><th>Elements left behind: now</th><th>With the fix</th><th>Event handlers left behind: now</th><th>With the fix</th></tr></thead><tbody>
${[['movie', 'A movie'], ['series', 'A series'], ['library', 'Library grid'], ['search', 'Search'], ['settings', 'Settings']].map(([k, n]) => `<tr><th scope="row">${n}</th><td>${LB[k].firstRound.nodes}</td><td>${LA[k].firstRound.nodes}</td><td>${LB[k].firstRound.listeners}</td><td>${LA[k].firstRound.listeners}</td></tr>`).join('')}
</tbody></table></div>
<small>After forced clean-up, 6 visits per page kind, measured without any network recording. Repeated visits to the same page add no further elements in either case; with the fix, visiting different movies no longer adds about 12 elements each time.</small>
${BB && BA ? `<div class="scroll"><table><thead><tr><th>The same ${BB.minutes}-minute browsing run (${BB.opened} pages), then ${BB.idleGc.length} minutes idle</th><th>Without the fix</th><th>With the fix</th></tr></thead><tbody>
<tr><th scope="row">Page elements in memory at the end (on Home)</th><td>${BB.idleGc.at(-1).nodes}</td><td>${BA.idleGc.at(-1).nodes}</td></tr>
<tr><th scope="row">Event handlers</th><td>${BB.idleGc.at(-1).listeners}</td><td>${BA.idleGc.at(-1).listeners}</td></tr>
<tr><th scope="row">The app's JavaScript memory</th><td>${BB.idleGc.at(-1).heapMB} MB</td><td>${BA.idleGc.at(-1).heapMB} MB</td></tr>
<tr><th scope="row">A fresh Home, for comparison</th><td>${BB.loopStart.nodes} elements, ${BB.loopStart.heapMB} MB</td><td>${BA.loopStart.nodes} elements, ${BA.loopStart.heapMB} MB</td></tr>
</tbody></table></div>
<p class="mute">The JavaScript memory is the same with and without the fix: its rise while browsing is compiled code and cached data, not the leftover pages. A third, smaller holder remains: Home remembers the last card it focused (to refocus its slot when a refresh drops it) even after that card is gone, which kept one earlier Home's rows (42 cards) in this run. Handed to the lead.</p>` : ''}
<p class="means"><b>What this means:</b> today the app keeps the last page you left (up to about 900 elements, with its pictures) in memory until you click or focus something else; with the fix it lets go of it at once. The rest of the slow memory rise is the browser compiling the app's code as it is used: it levels off (about +0.9 MB over the first five visits, then about 20 KB a visit and falling) and is not a leak.</p>` : ''}
${procs ? `<details><summary>Where the browser's memory sits after browsing (per process)</summary><div class="scroll"><table><thead><tr><th>Process</th><th>Memory (private)</th><th>Working set</th></tr></thead><tbody>${procs
  .sort((a, b) => b.privMB - a.privMB)
  .map((p) => `<tr><th scope="row">${esc(p.kind === 'main' ? 'browser (main)' : p.kind === 'gpu-process' ? 'graphics process' : p.kind === 'renderer' ? 'page (renderer)' : p.kind + (p.sub ? ' ' + p.sub : ''))}</th><td>${mb(p.privMB)}</td><td>${mb(p.wsMB)}</td></tr>`)
  .join('')}</tbody></table></div></details>` : ''}
</section>

<section class="band" id="playback">
<h2>Playback: smooth in every case, light on the machine; transcoding is the server's cost</h2>
<div class="scroll"><table class="play">
<thead><tr><th>Test (15 s each)</th><th>How it played</th><th>Press play → moving picture</th><th>Browser CPU, cores</th><th>Graphics: video decoder / drawing</th><th>Browser memory</th><th>Frames shown / dropped</th><th>Network</th><th>Test server CPU, cores</th></tr></thead>
<tbody>${playRows}</tbody></table></div>
<small>Direct play = the browser plays the file as it is; transcode = the server converts it to H.264 first (here because the browser cannot play MPEG-4 Part 2 in an AVI file). 720p, 24 fps test clips. Network for direct play is 0 because the whole 3.6 MB clip was already downloaded in the first second; on a full film it streams at the file's own rate. Test server at rest: ${idle ? (idle.docker.cpu.mean / 100).toFixed(3) : '–'} cores.</small>
<p class="means"><b>What this means:</b> playing video costs the browser less than a tenth of a core, because the graphics card's video decoder does the work (it shows 1 to 3 % busy). No frame was dropped. Styled (ASS) subtitles add a drawing layer run by a small WebAssembly program: a little more CPU (peaks around ${cores(play.find((r) => r.key === 'ass')?.browser.cpu_cores.p90)} cores) and about ${mb((play.find((r) => r.key === 'ass')?.browser.priv_mb.median ?? 0) - (play.find((r) => r.key === 'direct')?.browser.priv_mb.median ?? 0))} more memory. The expensive case is the server's: a file the browser cannot play is converted by the test server's processor, which ran flat out at its 3-core limit for the first seconds (it converts as fast as it can, far ahead of playback). On the real server the same happens for every viewer whose file needs converting; direct play costs the server almost nothing.</p>
</section>

<section class="band" id="server">
<h2>The app's server: idle at zero, and a burst of 64 page loads a second costs about 4 cores</h2>
<div class="scroll"><table>
<thead><tr><th>Server process (with its supervisor)</th><th>CPU, cores (average)</th><th>CPU peak</th><th>Memory in use (working set)</th><th>Memory (private)</th><th>Handles</th></tr></thead>
<tbody>${serverRows}</tbody></table></div>
<small>Burst: ${S?.loads} simulated first visits to Home (the ${S?.files} files a real first visit takes from this server), 10 at a time, finished in ${S?.burst.seconds} s; each took ${ms(S?.burst.pageMs.median)} (median). The live server was only observed, never touched.</small>
<p class="means"><b>What this means:</b> the server does nothing while nobody is loading pages (Jellyfin and the pictures do not pass through it). Each first visit costs it about ${Math.round(cpuPerLoad ?? 0)} ms of CPU, almost all of it compressing the same files again and again; return visits cost nearly nothing. Memory rises during a burst and settles; handles return to their resting count, so nothing leaks. The live site's server is even smaller at rest (it has been idle).</p>
</section>

<section class="band" id="privacy">
<h2>What the app stores in your browser</h2>
<div class="scroll"><table class="wide"><thead><tr><th>Where</th><th>Name</th><th>What it holds</th></tr></thead><tbody>${storageRows}</tbody></table></div>
<small>Measured after a real sign-in through the app's login screen and a walk through Home, a library, a movie, a series, search, settings, a few seconds of playback and the admin Overview: only <code>wholphin.session.v1</code> and <code>wholphin.deviceId</code> existed in local storage, six small Back-button keys in session storage, and nothing else. The "when used" rows are from the code.</small>
<p class="means"><b>What this means:</b> no tracking cookies, no hidden databases, nothing that keeps running after the tab closes. The one sensitive item is the Jellyfin access token in local storage, the normal place for a web app to keep a sign-in; the app's strict content rules (only its own scripts may run) protect it. "Sign out" removes it.</p>
</section>

<section class="band" id="telemetry">
<h2>Who the app talks to: your Jellyfin and its own server, nobody else</h2>
<div class="scroll"><table class="wide"><thead><tr><th>Host contacted</th><th>Requests</th><th>Data received</th><th>What and why</th></tr></thead><tbody>${hostRows}
<tr><td>Any other host</td><td>0</td><td>–</td><td>None during the whole test. The server's security rules allow the browser to reach only the app's own server, Jellyfin, and <code>image.tmdb.org</code> (movie posters on the Discover pages, which come from Seerr; switched off here). No analytics, no error reporting, no fonts or code from a CDN.</td></tr>
</tbody></table></div>
<h3>What Jellyfin receives</h3>
<div class="scroll"><table class="wide"><tbody>
<tr><td>On every request</td><td>A header naming the app and the browser: client "Wholphin Web", device name such as "Edge on Windows", the device id above, the app version, and the access token after sign-in. Jellyfin uses it to list the device under Dashboard → Devices. Pictures and the admin live connection carry the token in the address instead (Jellyfin's own rule for those).</td></tr>
<tr><td>While playing</td><td>"Playing", then "progress" every 5 seconds, then "stopped": which item and version, position, paused or not, muted, volume, chosen audio and subtitle track, direct play or transcode, a play-session id. This is the standard Jellyfin protocol: it gives "Continue watching", watched marks and the admin's "Now playing".</td></tr>
<tr><td>On sign-in</td><td>The user name and password, once, to Jellyfin only. The login dialog also opens a Quick Connect request in case you use it.</td></tr>
<tr><td>Only if you press it</td><td>"Send logs" and "Send media report" in Settings upload a text log to your own Jellyfin server's log folder. Nothing is sent anywhere automatically.</td></tr>
<tr><td>Other probes</td><td>Home asks Jellyfin whether the optional "Wholphin" server plugin is installed (<code>/wholphin/public</code>) and reads your saved display preferences.</td></tr>
</tbody></table></div>
<p class="means"><b>What this means:</b> the app sends nothing to the internet on its own. The official Jellyfin client, for comparison, also loaded Google's Chromecast script from <code>www.gstatic.com</code> on every start (${kb(F.table.home.sample.cold.byWho.other)}) and ran a ${lateF ? kb(lateF.bytes) : '5.5 MB'} speed test against the server.</p>
</section>

<section class="band" id="costs">
<h2>The biggest costs, and what I recommend</h2>
<ol class="costs">
<li><b>Browser memory grows while browsing</b> (about ${mb(B.phases.find((p) => p.name === 'rest on home').priv.median)} → ${mb(B.phases.find((p) => p.name === 'browse loop').priv.max)} in ten minutes). ${L ? leakCostLine() : 'The app\'s own share is small; most of it is the browser\'s picture cache.'} <i>Found and fixed (in review, not live yet):</i> two "last focused element" references kept the page you left alive (see Browsing). With the fix the page you leave is released; a third, smaller holder on Home is handed to the lead.</li>
<li><b>A full-size background picture is downloaded for every item, just to pick colours.</b> With the default "dynamic colour" backdrop, each movie or series page fetches its backdrop twice: once sized to the window, once at the original size for colour picking (100 to 260 KB each on the test server; originals on real libraries are often 1 to 5 MB). <i>Recommendation:</i> take the colours from a small version (for example 480 px wide). Expected gain: most of that download on every page with a backdrop, more on phones and slow links. The TV app does the same, so this is a deliberate copy to discuss before changing.</li>
<li><b>About a third of the requests to Jellyfin are the browser's permission checks.</b> Because the app and Jellyfin are on different addresses, the browser asks Jellyfin "may I?" (a CORS preflight) before most data calls (${PR ? Object.entries(PR.hosts['localhost:8097'].paths).filter(([p]) => p.startsWith('OPTIONS')).reduce((a, [, x]) => a + x.n, 0) : '–'} of ${PR?.hosts['localhost:8097'].requests} in the privacy walk). Locally that costs nothing; over the internet each check adds one round trip before the data. <i>Recommendation:</i> let the reverse proxy answer those checks with a long cache time (Access-Control-Max-Age), or serve Jellyfin under the app's own address.</li>
<li><b>The icon font is 420 KB (171 KB compressed) and every first visit loads it.</b> It is the full Font Awesome set as an old-style TTF, used for a few dozen icons. <i>Recommendation:</i> ship only the glyphs used, as WOFF2. Expected gain: about 150 KB less on each first visit, about a quarter of the app's own download.</li>
<li><b>The server compresses every file on every request.</b> About ${Math.round(cpuPerLoad ?? 0)} ms of server CPU per first visit. Harmless for a home server. <i>Recommendation:</i> compress once at build time (gzip and Brotli), which also makes the files about 15 % smaller.</li>
</ol>
<p class="means"><b>Bottom line:</b> the app performs well: fast, light at rest and during playback, and private. Nothing here needs urgent work; items 2 to 4 are cheap wins for people on slower connections.</p>
</section>

<section class="band" id="method">
<h2>How this was measured, and what was not</h2>
<p>Scripts are in <code>tools/perf/</code> and the raw results in <code>shots/out/perf/</code>. The app's server ran the live release (${esc(meta.commit ?? '')}) on a side port with its own settings; the live site and the real Jellyfin were never used. The test library is small (12 movies, 4 shows, 48 songs), so grids are short; a real library with thousands of items will scroll the same per screen but cache more pictures over time.</p>
<details><summary>Not measured here, and how to</summary>
<ul>
<li>Phones and slow networks: the Android engineer's emulator can run the same page set with network throttling.</li>
<li>Hardware decoding of HEVC and HDR, 4K: the hidden browser used the graphics card's decoder for H.264, but HEVC/HDR checks need a visible window, which is not allowed on the development machine while it is in use.</li>
<li>Seerr (Discover): switched off on the side server, so its proxy and its cookie were read from the code, not measured.</li>
<li>Firefox and Safari: not installed here.</li>
<li>Real-server transcoding: the test server has no hardware encoding; a server with a graphics card would show far lower CPU.</li>
</ul></details>
</section>

<script>
{
const D = ${DATA};
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function line(fig, series, opts) {
  const s = fig.querySelector('svg'), tip = fig.querySelector('.tip');
  const draw = () => {
    const W = s.clientWidth, H = s.clientHeight, m = { l: 44, r: 52, t: 12, b: 28 };
    if (!W || !H) return;
    const xs = series.flatMap((x) => x.pts.map((p) => p[0]));
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    const X = (t) => m.l + ((t - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
    let out = '';
    for (const b of opts.bands || []) if (/^browsing/.test(b[2])) out += '<rect x="' + X(b[0]) + '" y="' + m.t + '" width="' + Math.max(0, X(b[1]) - X(b[0])) + '" height="' + (H - m.t - m.b) + '" fill="' + css('--panel') + '"/>';
    series.forEach((sr, i) => {
      const ys = sr.pts.map((p) => p[1]), y1 = sr.max ?? Math.max(...ys) * 1.1;
      const Y = (v) => H - m.b - (v / (y1 || 1)) * (H - m.t - m.b);
      out += '<polyline fill="none" stroke="' + css(sr.color) + '" stroke-width="' + (sr.w || 1.5) + '" points="' + sr.pts.map((p) => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ') + '"/>';
      if (sr.dots) for (const p of sr.dots) out += '<circle cx="' + X(p[0]) + '" cy="' + Y(p[1]) + '" r="4" fill="' + css(sr.color) + '"/>';
      const ax = i === 0 ? m.l - 6 : W - m.r + 6, anchor = i === 0 ? 'end' : 'start';
      for (const f of [0, 0.5, 1]) out += '<text x="' + ax + '" y="' + (Y(y1 * f) + 4) + '" font-size="11" text-anchor="' + anchor + '" fill="' + css(sr.color) + '">' + sr.fmt(y1 * f) + '</text>';
      sr._Y = Y;
    });
    const step = W < 520 ? 300 : 120;
    for (let t = 0; t <= x1; t += step) out += '<text x="' + X(t) + '" y="' + (H - 8) + '" font-size="11" text-anchor="middle" fill="' + css('--mute') + '">' + Math.round(t / 60) + ' min</text>';
    s.innerHTML = out;
    s.onmousemove = (e) => {
      const r = s.getBoundingClientRect(), t = x0 + ((e.clientX - r.left - m.l) / (W - m.l - m.r)) * (x1 - x0);
      const parts = series.map((sr) => { const p = sr.pts.reduce((a, q) => (Math.abs(q[0] - t) < Math.abs(a[0] - t) ? q : a), sr.pts[0]); return sr.name + ': ' + sr.fmt(p[1]); });
      const band = (opts.bands || []).find((b) => t >= b[0] && t < b[1]);
      tip.textContent = Math.round(t) + ' s · ' + parts.join(' · ') + (band ? ' · ' + band[2] : '');
      tip.style.display = 'block';
      tip.style.left = Math.min(W - tip.offsetWidth, Math.max(0, e.clientX - r.left + 10)) + 'px';
      tip.style.top = '4px';
    };
    s.onmouseleave = () => (tip.style.display = 'none');
  };
  const ro = new ResizeObserver(draw); ro.observe(s); draw();
}
const cpuFig = document.getElementById('cpufig');
if (cpuFig && D.timeline.length) line(cpuFig, [
  { name: 'CPU', color: '--red', pts: D.timeline.map((r) => [r[0], r[1]]), fmt: (v) => v.toFixed(1), max: 1.5 },
  { name: 'memory', color: '--slate', pts: D.timeline.map((r) => [r[0], r[2] / 1024]), fmt: (v) => v.toFixed(1) + ' GB', max: 1.5, w: 2 },
], { bands: D.bands.map((b, i) => [b[0], b[1], b[2], i % 2]) });
const heapFig = document.getElementById('heapfig');
if (heapFig && D.heap.length) {
  const end = D.heap.at(-1)[0];
  line(heapFig, [{ name: 'JS heap', color: '--red', pts: D.heap, dots: D.leakIdle, fmt: (v) => v.toFixed(0) + ' MB', max: 32, w: 2 }], { bands: D.bands.map((b, i) => [b[0], b[1], b[2], i % 2]) });
}
}
</script>
</body></html>`

function leakVerdict() {
  const last = L.idleGc.at(-1)
  const perPage = ((B.loopEnd.heapMB - L.loopEnd.heapMB) / (B.opened - L.opened)) * 1024
  return `the app's memory rises quickly while new kinds of pages are opened for the first time (their program code is loaded once and stays), then slowly. After ${L.opened} pages it was ${L.loopEnd.heapMB} MB; after ${B.opened} pages in the ten-minute run, ${B.loopEnd.heapMB} MB, so each further page added about ${Math.round(perPage)} KB. Left idle for ${L.idleGc.length} minutes, long enough for the app's 10-minute data cache to expire, it only fell to ${last.heapMB} MB, and ${last.nodes - L.loopStart.nodes} page elements and ${last.listeners - L.loopStart.listeners} event handlers stayed behind. That is not a runaway leak. The cause of the elements that stayed behind is found below.`
}
function leakCostLine() {
  return `The bulk is Edge's own: after browsing, its graphics process held ${mb(L.processes.find((p) => p.kind === 'gpu-process')?.privMB)} (decoded pictures) and the page ${mb(Math.max(...L.processes.filter((p) => p.kind === 'renderer').map((p) => p.privMB)))}; Edge gave about ${mb(L.phases.find((p) => p.name === 'end loop').priv.median - L.phases.find((p) => p.name === 'rest after loop').priv.median)} back by itself within minutes of idling. The app's own JavaScript share is small (${L.loopStart.heapMB} → ${L.idleGc.at(-1).heapMB} MB) and the part that does not come back is mostly the browser's compiled code for the app, which levels off; the real leftover was the last page left, held by two focus references (fix in the Browsing section).`
}

writeFileSync(path.join(OUT, 'report.html'), html)
console.log('wrote', path.join(OUT, 'report.html'), Math.round(html.length / 1024), 'KB')
