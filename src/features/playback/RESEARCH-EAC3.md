# Research: playing AC-3 / E-AC-3 sound in browsers without a decoder (2026-12-05)

Question from the project owner: can Wholphin Web direct-play files whose sound is AC-3 or E-AC-3 in Chrome and
Firefox, which have no decoder for it, instead of the server converting the sound to AAC (today, about 1.4
CPU-seconds per minute of film; `engine/probeMedia.ts`, `capabilities.ts`, DECISIONS T-59)? Research only: nothing
was installed, downloaded or measured. Generic web searches only.

## Verdict: case B — the parts exist, the player around them does not

- **The decoder exists and is ready:** `@mediabunny/ac3`, FFmpeg's `ac3` and `eac3` decoders compiled to
  WebAssembly, an extension of the Mediabunny media library.
- **The demuxer exists:** Mediabunny reads Matroska and MP4 over HTTP and hands out decoded audio as Web Audio
  `AudioBuffer`s.
- **Missing:** nobody has published a player that plays a native `<video>` picture with sound decoded this way, kept
  in sync. Jellyfin's web client, Plex and Emby all convert the sound on the server; no Jellyfin client does this.
  Mediabunny's own media-player example draws the picture on a canvas and uses the audio clock.

So we would adapt: keep our `<video>` for the picture and write a "sound companion" that follows the video's clock.

## Candidates

| Candidate | What it is | Licence | Size | Fit |
|---|---|---|---|---|
| **[`@mediabunny/ac3`](https://mediabunny.dev/guide/extensions/ac3) + [Mediabunny](https://github.com/Vanilagy/mediabunny)** (v1.66.5) | FFmpeg `ac3`/`eac3` decoders in WASM, running in a Web Worker, plugged into Mediabunny's decoding (`registerAc3Decoder()`). Mediabunny reads MKV and MP4 from a URL (`UrlSource`, lazy reads with prefetch and a 64 MiB cache) and gives `AudioBuffer`s (`AudioBufferSink`). | MPL-2.0 (both packages); the FFmpeg inside is LGPL-2.1+, built with "no GPL, version 3 or nonfree components" ([packages/ac3](https://github.com/Vanilagy/mediabunny/tree/main/packages/ac3)). | `build/ac3.js` 710 KB, min bundle 1.18 MB (WASM inlined); Mediabunny min 760 KB, smaller when tree-shaken (uncompressed sizes from [jsdelivr](https://data.jsdelivr.com/v1/packages/npm/@mediabunny/ac3@1.66.5)). Loaded only when such a file plays. | **Best.** Maintained, both codecs, keeps the source's channel count (from the worker source; not tested). Needs WASM SIMD (`-msimd128`) and `wasm-unsafe-eval` in a CSP. |
| [libav.js](https://github.com/Yahweasel/libav.js) (+ [libavjs-webcodecs-polyfill](https://github.com/ennuicastr/libavjs-webcodecs-polyfill)) | FFmpeg in WASM; the polyfill offers a WebCodecs `AudioDecoder` for any codec of the build. | LGPL (FFmpeg), wrapper 0BSD | No published build has AC-3/E-AC-3: we would build our own variant (1.5–3 MiB for complete builds; small for one decoder). | Possible, more work: own build in CI, own demuxing. |
| [ac3.js](https://github.com/DanielleHuisman/ac3.js) (and a [fork](https://github.com/mrslain/ac3.js)) | Pure-JavaScript AC-3 decoder for Aurora.js. | MIT | small | **No:** AC-3 only (E-AC-3 is an open roadmap item), old framework, no streaming beside a `<video>`. |
| Chromium flag [`enable_platform_ac3_eac3_audio`](https://github.com/cjw1115/enable-chromium-ac3-ec3-system-decoding) | A build flag that lets Chromium use the operating system's decoder. | — | — | **No** for stock Chrome; it only explains why Edge (with a Windows decoder) and Safari can play it. |

Not found: any hls.js or Shaka plugin for software audio decoding; a usable mpv/libmpv or VLC build for the
browser; a Jellyfin, Plex or Emby web client that decodes these codecs itself.

## Licence and patents

- **Licence:** MPL-2.0 may be combined with GPL-2.0 through its "Secondary Licenses" clause (§3.3), unless a file
  is marked "Incompatible With Secondary Licenses". The LICENSE file holds that text only as the Exhibit B
  template; individual file headers were not checked. LGPL-2.1+ FFmpeg is compatible with GPL-2.0-only, and its
  source must be offered (link the FFmpeg version and the package's build script in the third-party notices).
  `LICENSE-EXCEPTION.md` covers Apache-2.0 only; no change needed for MPL/LGPL. Not legal advice.
- **AC-3:** the last US patents expired on 2017-03-20
  ([Gigazine](https://gigazine.net/gsc_news/en/20170321-ac-3-patent-expired)).
- **E-AC-3:** the last US patent usually cited, US7516064, shows "Expired - Lifetime", adjusted expiration
  2026-01-30 ([Google Patents](https://patents.google.com/patent/US7516064B2/en); Google calls its status an
  assumption, not a legal conclusion; [HydrogenAudio](https://hydrogenaudio.org/index.php/topic,122053.0.html)
  counted five live US patents in 2022, the last ending January 2026). Other countries were not confirmed.
- **Trademarks:** "Dolby" and "Dolby Digital (Plus)" are trademarks; name the codecs "AC-3" / "E-AC-3" in the UI
  ([FFmpeg list reply](https://ffmpeg.org/pipermail/libav-user/2022-August/013129.html)).

## Design sketch (the B adaptation)

1. **Detection:** WASM SIMD present (Chrome 91+, Firefox 89+, Safari 16.4+; from general knowledge, not re-checked)
   and the new preference on → the device profile lists `ac3` / `eac3` as direct-play audio where the browser
   plays the picture's container (MKV in Chromium; MP4). Safari and Edge with a system decoder keep the native path.
2. **Picture:** the `<video>` plays the file directly, with its own sound muted. Chromium plays an MKV whose sound
   it cannot decode as a silent picture (already noted in `engine/README.md`). MP4 with E-AC-3 in Chrome is
   untested and may instead fail with an error.
3. **Sound companion:** the decoder is loaded on demand. Mediabunny `Input(UrlSource(streamUrl))` opens the audio
   track matching the chosen stream index, and `AudioBufferSink.buffers(t)` feeds `AudioBufferSourceNode`s
   scheduled against `video.currentTime`, through a gain node (volume, mute). The browser downmixes 5.1 to the
   output's channels.
4. **Clock:** the video is the master. Every ~250 ms the companion compares itself with `video.currentTime` and
   re-schedules when it is off by more than ~40 ms. `pause`, `waiting`, `seeking`/`seeked`, `ratechange` and
   `ended` stop it or restart it.
5. **Fallback:** any failure (no SIMD, decode error, CORS or range refusal, persistent drift) → `retry()` on today's
   path (the server converts the sound), on the existing ladder.

**Biggest design catch: the file is downloaded twice.** In MKV and MP4 the sound is interleaved with the picture,
so the companion reads almost the whole file again: twice the bandwidth (a 40 Mb/s remux becomes about 80 Mb/s).
That is fine on a LAN and bad on a slow remote link. The alternative is one download:

- Mediabunny demuxes the file once and feeds the picture to Media Source Extensions as fragmented MP4, while the
  sound is decoded in WASM.
- In effect, that is our own small hls.js-like player.
- It costs more (see "Path 2" below) and also covers files whose container the browser cannot open (Firefox and
  MKV).

## Estimate (one developer agent, working days)

| | Path 1: second download for the sound | Path 2: one download, MSE + companion |
|---|---|---|
| **Development** | | |
| Detection, profile, preference, lazy loading | 1–2 | 1–2 |
| Decoder and demux path (track mapping, auth URL, worker) | 3–5 | 6–10 (also the video remux into MSE) |
| A/V sync and clock, drift correction | 2–4 | 3–5 |
| Seek, pause, buffering, speed, volume, track switching | 2–4 | 3–6 |
| Fallback to server conversion, reporting, debug overlay | 1–2 | 2–3 |
| **Development total** | **9–17** | **15–26** |
| **Testing** | | |
| Unit tests (clock math, scheduling, detection) | 1–2 | 2–3 |
| Browser tests on the throwaway server: Chromium/Edge, Firefox, WebKit (small test files to add) | 2–3 | 3–5 |
| Long-play sync drift (real-time runs of 1–2 h) | 1–2 | 1–2 |
| Seek stress, track switching, pause/resume | 1–2 | 2–3 |
| CPU, memory and bandwidth measurement | 1 | 1–2 |
| Phones (Android emulator; iOS keeps its native decoder) | 1–2 | 1–2 |
| **Testing total** | **7–12** | **10–17** |

Assumptions:

- Mediabunny's decoder works as documented.
- The throwaway server can get short AC-3 5.1 and E-AC-3 5.1 test files in MKV and MP4.
- The current engine stays; the companion is a separate module.
- No Safari work: Safari decodes these codecs itself.

Biggest risks to the estimate:

- **Playback speed.** Changing the rate of an `AudioBufferSourceNode` also changes the pitch. Keeping the pitch
  needs a time-stretch library; otherwise any speed other than 1x falls back to the server.
- **Chrome and MP4.** Chrome may refuse an MP4 with E-AC-3 outright instead of playing a silent picture.
- **Bandwidth (path 1).** Every such file is downloaded twice.
- **Cross-origin range requests.** They must work against a remote server.
- **Output latency.** Bluetooth headsets need a latency correction (`AudioContext.outputLatency`).
- **Patents outside the US.** Their status is unconfirmed.
- **CPU.** Unmeasured. FFmpeg's AC-3 decoder is very cheap natively, so a WASM decoder is expected to use well
  under 1 % of one core, but this needs a measurement. Trying it needs the npm packages `mediabunny` and
  `@mediabunny/ac3` (about 2 MB unpacked), which have not been downloaded.

## Sources

[mediabunny.dev AC-3 extension](https://mediabunny.dev/guide/extensions/ac3),
[registerAc3Decoder](https://mediabunny.dev/api/registerAc3Decoder),
[formats and codecs](https://mediabunny.dev/guide/supported-formats-and-codecs),
[reading media files](https://mediabunny.dev/guide/reading-media-files),
[media sinks](https://mediabunny.dev/guide/media-sinks),
[media-player example source](https://raw.githubusercontent.com/Vanilagy/mediabunny/main/examples/media-player/media-player.ts),
[packages/ac3](https://github.com/Vanilagy/mediabunny/tree/main/packages/ac3),
[ac3 package.json](https://raw.githubusercontent.com/Vanilagy/mediabunny/main/packages/ac3/package.json),
[Mediabunny LICENSE](https://raw.githubusercontent.com/Vanilagy/mediabunny/main/LICENSE),
[jsdelivr listing](https://data.jsdelivr.com/v1/packages/npm/@mediabunny/ac3@1.66.5),
[libav.js](https://github.com/Yahweasel/libav.js),
[libavjs-webcodecs-polyfill](https://github.com/ennuicastr/libavjs-webcodecs-polyfill),
[ac3.js](https://github.com/DanielleHuisman/ac3.js),
[Chromium AC-3 flag](https://github.com/cjw1115/enable-chromium-ac3-ec3-system-decoding),
[US7516064B2](https://patents.google.com/patent/US7516064B2/en),
[HydrogenAudio thread](https://hydrogenaudio.org/index.php/topic,122053.0.html),
[Gigazine AC-3](https://gigazine.net/gsc_news/en/20170321-ac-3-patent-expired),
[FFmpeg list reply](https://ffmpeg.org/pipermail/libav-user/2022-August/013129.html). Not readable: the Phoronix
article on E-AC-3 (HTTP 403).
