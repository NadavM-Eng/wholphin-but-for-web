# Performance engineer's notes

Read first in every task; update after every task. Tracked file: no private data (no names, serials, addresses).

## Standing permissions (2026-12-04, from the project owner; written here by the lead)

The project owner allows running several subagents for tests, and Playwright with headless browsers using several accounts; the owner can create extra user accounts if needed.
- Subagents for mechanical test work (scripted runs, collecting numbers, repeats). You write their scripts and briefs and own the conclusions. Each gets the safety rules that apply to it.
- Several headless, muted browsers at once, each signed in as a different user, for load tests only (otherwise one browser at a time). Ramp up in steps, warn in your session before a heavy run and say how long, and stop everything afterwards. Keep concurrent streams to seconds and stop the sessions.
- Accounts: create obviously fake test users on your test server (8097) yourself and remove them afterwards. For accounts on a production server, ask the project owner in your session and say what for. Load tests against the production server (8096) only with the project owner's explicit yes to that specific test.
- Test servers: 8097 is yours alone; 8098 belongs to the admin panel developer.

## Machine (measured 2026-12-04)

The machine's description is in `shots/out/perf/MACHINE.md` (local, not published). Headless Edge uses the real GPU (the GPU process shows dedicated GPU memory and 3D engine time), so GPU numbers are real.
- Test Jellyfin (8097) runs in Docker, capped at 3 CPUs, software transcoding (`HardwareAccelerationType: none`).

## How I measure

All scripts in `tools/perf/`, output in `shots/out/perf/` (git-ignored). One headless muted Edge at a time.

- **Side server:** a copy of the production release (`dev/native/releases/<commit>`, read only) in `shots/out/perf/native-home/`, started with
  `$env:WW_NATIVE_HOME='<repo>\shots\out\perf\native-home'; tools\windows\start.ps1 -Config $env:WW_NATIVE_HOME\perf.env`
  (port 8093, `JELLYFIN_URL=http://localhost:8097`, Seerr off, access log off). Stop with the same `WW_NATIVE_HOME` and
  `tools\windows\stop.ps1 -Port 8093 -Config $env:WW_NATIVE_HOME\perf.env` (without -Config it looks for server.env and fails). Port 8091 belongs to the packaging agent's tests (`dev/native/test-8091.env`); do not use it.
- **Sign-in:** `lib.mjs signIn()` calls AuthenticateByName on 8097 with device id `wholphin-perf-<kind>` (jfweb runs use
  `wholphin-perf-jfweb-<kind>`); the app's `wholphin.session.v1` is written by an init script. A second sign-in on the same device id
  revokes the first token: one sign-in per device id per run.
- **ids.json:** `node tools/perf/ids.mjs` (library and item ids of the test server).
- **load.mjs** `[wholphin|jfweb] [runs]`: per page one discarded warm-up load, then N x (cold load in a fresh context, warm reload in the
  same context). Bytes = CDP `encodedDataLength` (wire bytes incl. headers); "settled" = finish of the last response before 1 s of network
  quiet; FCP/LCP from PerformanceObserver; long tasks = sum of (duration - 50 ms). Run 0's cold load also waits 12 s to catch background
  requests (jellyfin-web's 5.6 MB bitrate test). A worker script request never finishes at page level: open > 5 s without an answer does
  not block "quiet".
- **browse.mjs** `[which] [minutes]`: sample.ps1 on the browser's process tree (root found by a `--wholphin-perf-tag` flag), phases: rest 60 s,
  arrow keys through Home rows 40 s, wheel-scroll the Movies grid 40 s, N minutes of in-app browsing (open card, scroll, Back; library and
  Back), rest. JS heap after forced GC at loop start/end (CDP HeapProfiler.collectGarbage).
- **sample.ps1:** once a second: CPU (sum of process CPU time / wall time; 1.0 = one logical core), working set, private bytes, handles,
  GPU Engine utilisation per engine type and dedicated GPU memory (Windows perf counters, filtered by pid; same as Task Manager).
- **playback.mjs:** 15 s each of direct play, transcode, ASS subtitles; `getVideoPlaybackQuality()`, CDP bytes, `docker stats` of the test
  container, `/Sessions` (admin) for play method; leaves by Back, then deletes any active encoding of its device ids.
- **server.mjs** `<supervisor pid> [live supervisor pid] [loads] [parallel]` (baseline used 500 x 10): 20 s rest, burst of simulated cold Home loads (the files a real cold Home took from the app's
  server, 6 at a time per load, 10 loads in parallel), 20 s after.
- **privacy.mjs:** real sign-in through the login dialog, main pages, 6 s of playback, admin Overview; every host and path, the Jellyfin
  auth header (token redacted), session report bodies (keys only), cookies, storage keys, IndexedDB, caches, service workers.

- **report.mjs:** builds `shots/out/perf/report.html` from the JSON files; published as a private artifact page (link: `shots/out/lead/admin-mock2/CANVAS.md`, local).
- **edge-baseline.mjs:** empty headless Edge (about:blank) for 20 s, to separate the browser's own memory from the app's.
- `tools/low-priority.ps1` was NOT running during the 2026-12-04 baseline (test browsers at Normal priority).

## Baselines: 2026-12-04, release 3a2521b (production release), test server 10.11.11, Edge 158 headless 1920x1080

Medians of 5 runs; settled = last response before 1 s quiet. Cold = fresh context. Spread between runs under 0.25 s.

| Page | Cold FCP | Cold settled | Cold bytes | Req | Warm settled | Warm bytes | jfweb cold settled / bytes |
|---|---|---|---|---|---|---|---|
| Home | 140 ms | 890 ms | 1477 KB | 137 | 827 ms | 44 KB | 705 ms / 2540 KB |
| Library grid | 264 ms | 514 ms | 950 KB | 116 | 382 ms | 21 KB | 585 ms / 2396 KB |
| Movie | 156 ms | 766 ms | 1429 KB | 119 | 707 ms | 56 KB | 670 ms / 2542 KB |
| Series | 144 ms | 711 ms | 1125 KB | 81 | 664 ms | 26 KB | 587 ms / 2148 KB |
| Search | 152 ms | 312 ms | 687 KB | 97 | 252 ms | 28 KB | 679 ms / 2071 KB |
| Admin Overview | 140 ms | 250 ms | 465 KB | 72 | 241 ms | 23 KB | 1457 ms / 1993 KB |

- Home's settled time includes the deliberate 500 ms backdrop wait; its LCP is ~1.7 s (backdrop fade). jfweb adds a 5.6 MB
  `/Playback/BitrateTest` ~6 s after each fresh start and loads `www.gstatic.com` (Cast SDK, 15 KB). Wholphin JS heap 6-8 MB
  after load (jfweb 12-21), 0 ms long tasks (jfweb 20-38 ms).
- Browsing (whole Edge tree, private bytes): rest on Home ~0.01 cores, 396 MB; arrow keys through rows 0.16 cores; wheel-scroll grid
  0.48 cores, GPU 3D 4 %; 10-min browse loop (51 pages opened) 0.44 cores mean, 1.43 max, private memory median 1.08 GB, max 1.33 GB;
  JS heap after GC 6.2 MB -> 15.1 MB (query cache gcTime is 10 min; see leak check). jfweb rest 0.006 cores / 479 MB, grid scroll 0.26 cores.
- Playback (15 s, 720p24): direct 1.0 s to moving picture, 0.08 cores, video decoder 1.4 %, 0 dropped; transcode (MPEG-4 AVI) 1.9 s,
  0.10 cores, 3.3 Mbit/s, test server mean 0.67 cores, peak 3.0 (its cap; ffmpeg 315 fps, software, throttling off); ASS subtitles
  1.0 s, 0.09 cores mean (p90 0.21), +~125 MB private memory (jassub worker).
- Server (supervisor + server tree): rest 0 CPU, WS 170 MB; burst of 500 cold Home loads (60 files each, 10 parallel) in 7.7 s =
  65 loads/s, 3.6 cores mean (on-the-fly gzip, hono `compress()`), ~55 ms CPU per cold load; handles 646 -> 734 -> 646.
  A production instance (8090) at rest: 0 CPU, WS 24 MB, private 91 MB, 617 handles.
- Privacy walk: hosts = app server + Jellyfin only; 83 of 256 Jellyfin requests were CORS preflights; no cookies, IndexedDB,
  Cache Storage or service worker; localStorage after the walk = `wholphin.session.v1`, `wholphin.deviceId`.

- Leak check (`LEAK_CHECK=660 node tools/perf/browse.mjs wholphin 3`): 16 pages -> JS heap 5.9 -> 13.2 MB; after 11 min idle (query
  cache expired) still 12.9 MB, +1159 DOM nodes, +367 listeners vs a fresh Home. 10-min run (51 pages) ended at 15.1 MB, so ~54 KB per
  extra page: mostly one-time (route code) plus a slow creep. Per process after browsing: GPU process 445 MB private, renderer 154 MB,
  main 53 MB; Edge released ~360 MB by itself while idle. Empty headless Edge: 274 MB private, 0.006 cores.
- Report: published as a private artifact page (link: `shots/out/lead/admin-mock2/CANVAS.md`, local; rebuild with `node tools/perf/report.mjs`, republish the same slug).
- Raw trace caveat: the first 10-min run's per-second CSV was overwritten by the leak run (same file name; fixed since: leak runs write
  `browse-<which>-leak.csv`). Its phase averages are in browse-wholphin.json.
- jfweb browse loop wandered off the app (opened 2 pages): only rest and grid-scroll phases are comparable; fix the jfweb card selector
  and Back handling before comparing long browsing.

## Open leads (2026-12-04)

- FOUND 2026-12-04, FIX APPLIED to the working tree on the lead's request (not committed; lead reviews/commits):
  `lastContentFocus` (src/app/shell/shellFocus.ts) and `leftToNothing` (src/features/common/hoverIntent.ts) are now WeakRefs.
  Both were needed (hover-only patch still left 380 nodes). Unit tests: one per module, using Node's gc switched on at run time
  (`v8.setFlagsFromString('--expose-gc')` + `vm.runInNewContext('gc')`, imported dynamically because src has no Node types); both
  fail without the fix. The shellFocus one sits first in its file: frame loops left by later cases stop V8 from clearing WeakRef
  targets in time (kept in `weak_refs_keep_during_job`).
  Before/after on two real builds of 18980a3 (`tools/perf/build-variant.ps1`, releases `18980a3-before` / `18980a3-after` in the
  perf native home): leakhunt nodes left after one visit 380/215/429/547/918 -> 33/9/37/60/20 (movie/series/library/search/settings),
  listeners 48/23/85/170/196 -> 0/0/0/7/0. Same 3-min browse + 2-min idle (16 pages): nodes 1980 -> 1493, listeners 998 -> 835,
  JS heap 13.0 -> 13.2 MB (unchanged: heap growth is compiled code + cached data, not the leftover pages).
- First fix committed by the lead as 50d8f80. Follow-up (applied, not committed, 2026-12-04):
  - `lastFocused` in src/features/home/HomePage.tsx (refocus-a-dropped-card memory) -> WeakRef. Browser test
    `home.spec.ts` "…also when browsing with the mouse" (desktop): 42 old Home cards alive without the fix, 0 with it.
  - Fourth holder: `origin` in src/ui/lib/inputModality.ts (element of the last key/pointer press; Enter on a card or the Back
    key sets it to an element of the page being left) -> WeakRef. Browser test `home.spec.ts` "Home lets go of the cards of
    the Home it replaced…" (keyboard): 42 -> 0. Unit test in inputModality.test.ts fails without the fix.
  - Same browse run (LEAK_CHECK=120, 3 min, 16 pages) on builds of 50d8f80: as committed 1493 nodes / 835 listeners / 13.2 MB;
    + origin 1493 / 835 / 13.2; + origin + Home 1038 / 675 / 13.1. leakhunt per page unchanged (pushState scenario has no press).
  - Counting leftovers in a browser test: CDP `Runtime.queryObjects(HTMLElement.prototype)` (collects garbage first) and filter
    `!isConnected && hasAttribute('data-home-pos')` in try/catch (the list includes prototypes). Playwright's role checks put a
    `__playwright_snapshot_cache_` on elements that links old elements together; it is not a root, the app's reference is.
  - series.spec.ts:190 tab-switch step now dispatches blur/focusout -> window blur -> window focus -> focus/focusin on the same
    card (Playwright's Chromium never re-focuses a page brought to front). Passes 3/3 in bundled Chromium and in Edge; with
    `isFocusReturn` forced false it fails at that step (selection jumps back), so it still proves the episode-hover fix.
- File-name trap: browse.mjs LEAK_CHECK writes `browse-wholphin-leak.json` / `raw/browse-wholphin-leak.csv`; later leak runs overwrote
  the first leak check, so the report can no longer be regenerated as published. The published artifact (version 3) is the source
  of truth; the local regenerated copy is `report-regenerated-STALE.html`. Next time give each run its own label.
- Remaining per-visit heap creep is V8 compiled code (heap snapshot "code" +1.5 MB over 30 visits), decaying: +0.9 MB over the
  first 5 visits, ~20 KB/visit by visit 30. Not a leak. CDP Network recording adds its own retained request data: leak tests use NO_NET=1.
- Tools: `build-variant.ps1` (commit + patch -> test release in the perf home), `leakhunt.mjs` (same page kind N times, GC, nodes/listeners/heap per round; SNAPSHOT=1, NO_NET=1), `heapdiff.mjs`
  (snapshot diff, detached nodes, retainer paths), `heapclosure.mjs` (event-listener closures whose scope holds a detached node).
  Minified names: map a scope variable back to source by grepping the chunk for its assignments (e.g. `Ko=` in index-*.js).

- Dynamic-colour backdrop fetches the original-size backdrop for colour extraction (`backdropColorSourceFor`,
  src/app/shell/backdropService.ts) on top of the window-sized one: 100-260 KB each on the test server, likely MBs on real libraries.
- `fa_solid_900.ttf` (420 KB raw / 171 KB gzip) is loaded on every cold visit; a WOFF2 subset would save ~150 KB.
- Server compresses each static response on every request (server/app.ts `compress()`); precompressed gzip/brotli would remove it.
- CORS preflights: Jellyfin answers OPTIONS without Access-Control-Max-Age.
- Not yet measured: phones/throttled network, HEVC/HDR hardware decode (needs a visible window), Seerr pages, a real-size library,
  hour-long sessions.
