# Plugin settings host: how it works, what it prevents, what production needs

Built 2026-12-05 (admin panel, Plugins); hardened the same day after an independent security review (findings HIGH-1, MEDIUM-2, MEDIUM-3, LOW-1 to LOW-7, each with a test; see "Review fixes" below).

## Pieces

| Piece | File |
|---|---|
| Catalogue + installed list, update available, "runs on this server" | `src/features/admin/plugins/pluginsModel.ts` (tests next to it) |
| Queries and mutations (install a version, enable/disable, uninstall, cancel install, repositories); every change refreshes the plugin list, config pages and system info, so the restart line follows | `src/features/admin/api/plugins.ts` |
| The frame (parent side): bridge, messages, confirmations, folder picker, links, frame height | `src/features/admin/plugins/PluginSettingsFrame.tsx` |
| What a plugin may ask for (explicit list) | `src/features/admin/plugins/settingsBridge.ts` (tests next to it) |
| The host page + jellyfin-web stand-ins | `public/admin-plugin-host/` (`index.html`, `host.js`, `host.css`) |
| Dev harness, hostile page | `src/features/admin/plugins/PluginHostDevPage.tsx` at `/dev/plugin-host` (dev server only) |
| Proof | `e2e/specs/admin-plugin-host.spec.ts` |

## How a page runs

1. The admin panel puts `<iframe sandbox="allow-scripts allow-forms" src="/admin-plugin-host/index.html">` in the page, inside a dashed border captioned "Content from <plugin>". No `allow-same-origin`, so the frame's origin is opaque; no `allow-popups`, no `allow-top-navigation`, no downloads.
2. The host says `ready`; the parent answers `init` with a random session token (plus plugin id, page name, the signed-in user's id, the theme as CSS variables). From then on the parent answers only messages from that frame's window, with the sandbox's origin `null`, carrying that token. A second `ready` or a second load of the iframe means another document is in it (the page navigated): the parent stops answering, removes the frame and says the page cannot be drawn.
3. The host asks the parent for the page HTML (`getPage`), translates `${Key}` strings, inserts the `data-role="page"` element, re-creates its inline scripts, loads a `__plugin/<name>` controller as a Blob module and calls `new Controller(view, params)`, then fires `viewinit/viewbeforeshow/viewshow` (and the `page*` names).
4. Every server call the page makes (`ApiClient.getPluginConfiguration`, `updatePluginConfiguration`, `getNamedConfiguration`, `getUsers`, `fetch/ajax/getJSON` on `ApiClient.getUrl` paths) is a message to the parent. The parent type-checks every field (`parseHostMessage`, `parseCall`), checks the call against the plugin's allowance, limits it (8 in flight, 20 a second; more get 429) and makes it with its own session; the frame only gets the answer.
5. Allowance: the plugin's own `Plugins/{id}/Configuration`, its own configuration pages, the list of people (id and name only), plus per-plugin extras listed by hand in `EXTRAS` (a Map; Playback Reporting: named configuration `playback_reporting`, `GET user_usage_stats` and below it on a `/` boundary; TMDb: exactly `GET tmdb/ClientConfiguration`). A requested path must hold only `A-Z a-z 0-9 . _ ~ - / % = & ? + ,` (no control characters, spaces or backslashes), no `.`/`..`/empty segment, no `%2e`/`%2f`/`%5c`, no leading `/` or scheme, and the browser's URL parser must give back exactly the same path (`canonicalPath`); only that canonical path and query are sent. A refusal reaches the page as an HTTP 403-shaped error.
6. `Dashboard.alert`, `processPluginConfigurationUpdateResult`, `confirm`, `DirectoryBrowser`, external links and the frame's height go to the admin panel. Notices and dialog titles start with the plugin's name ("Playback Reporting asks: …"); only one dialog at a time (anything asked meanwhile is answered "no"); a link opens only after a dialog that shows its host and full address, then in a new tab with `noopener`; the host only forwards real (`isTrusted`) clicks on links.

## What the sandbox prevents (tested by the hostile page, every item "blocked")

| The page tries | Result |
|---|---|
| `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie` | SecurityError (opaque origin: no storage at all, so no sign-in token) |
| `parent.document`, `parent.localStorage`, `top.location` | SecurityError (cross-origin) |
| `fetch` to the app or to Jellyfin | blocked (`connect-src 'none'`), and the frame holds no token anyway |
| A path with a tab, a newline or `%2e%2e` inside an allowed prefix (`user_usage_stats/.\t./.\t./Auth/Keys`) | refused by the parent (403); before the fix the browser's URL parser stripped the tab and resolved `..` |
| A `ui` message posted straight to the parent without the session token (open a link, a confirmation) | ignored: nothing opens |
| Navigating its own frame away | the parent drops the frame at once (second `ready` or second load) and answers nothing more |
| Another plugin's settings, server settings (`network`), any other API path through the bridge | refused by the parent (403) |
| `ApiClient.accessToken()` | empty |
| `window.open` | no window (no `allow-popups`) |

What it does not prevent, kept in mind:
- A plugin page acts with the administrator's power within its allowance: it can read and change its own settings (it could already do that in jellyfin-web, with far more power there: jellyfin-web pages run with the full token).
- It can show what it likes inside its frame, always inside the border that names it.
- `connect-src 'none'` stops `fetch`, XHR, WebSocket and EventSource, but not everything that leaves the machine: it can still navigate its own frame (the parent then drops it; the new page gets no answers), start a WebRTC connection (no CSP directive stops it in Chrome) or cause DNS prefetches. What it could carry out that way is only what it already holds: its own settings and the people list. It never holds a token.
- The people list (ids and names) is given to every plugin page; it is what jellyfin-web gives them too.

## Production headers (built 2026-12-05, approved by the lead)

`server/security.ts`:
- `/admin-plugin-host/*` gets its own policy, `PLUGIN_HOST_CSP`: `default-src 'none'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'; frame-ancestors 'self'; sandbox allow-scripts allow-forms`. The `sandbox` directive keeps the page sandboxed even when it is opened in a tab of its own.
- Every other path keeps the app policy unchanged (`frame-ancestors 'none'`, `script-src 'self' 'wasm-unsafe-eval'`), plus `https://repo.jellyfin.org` in `img-src` for the catalogue pictures (one SPA document serves every route, so the host is allowed for all app pages; it only ever serves pictures).
- Tests (`server/server.test.ts`, "the plugin settings host"): the host path gets exactly `PLUGIN_HOST_CSP` (no fetch, XHR or WebSocket, framing by the app only, sandbox); `/`, `/admin/plugins`, `/admin-plugin-hostile` and an asset keep the app policy (`frame-ancestors 'none'`, no `unsafe-inline`); `img-src` names `repo.jellyfin.org` and no wildcard `https:`.
- Measured before building (scratch `csp-measure.mts`, headless Edge, a fake origin): with the app policy on the host path the frame does not load at all; with the host policy the frame, an inline script, a Blob controller and a catalogue picture all load.
- Not run by the admin developer: `native:parity` (it lives in `tools/windows/`, which this role must not touch). Both the Docker image and the native release serve `server/`, so they should send the same headers; the lead runs the parity check.

## Threat model (for the independent review)

- **Assets**: the administrator's Jellyfin token (in the app's storage), the app's cookies, the server's settings and users, other plugins' settings.
- **Attacker**: a plugin's settings page (HTML and scripts from the plugin's package, i.e. from its repository), possibly hostile or compromised.
- **Boundary**: the sandboxed frame (opaque origin) and the parent's bridge. Everything the page can do outside its frame goes through `bridgeGuard.parseHostMessage()` (token, types) and `settingsBridge.refusal()` (allowance, canonical paths); the allowance is explicit and per plugin (`EXTRAS`).
- **Allowance list** (complete): its own `GET/POST /Plugins/{its id}/Configuration`; its own configuration pages (`/web/ConfigurationPage?name=` for names the server lists under its id); `GET /Users` reduced to id and name; Playback Reporting: named configuration `playback_reporting` (read and write) and `GET user_usage_stats` and below; TMDb: exactly `GET tmdb/ClientConfiguration`. Paths are made canonical first (see step 5) and only the canonical path is sent.
- **What the frame cannot do** (each tested by the hostile page in `e2e/specs/admin-plugin-host.spec.ts`, run under the real header policy `PLUGIN_HOST_CSP` served on the host's files): read `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`; touch `parent.document`, `parent.localStorage`, `top.location`; `fetch` the app or Jellyfin; call the bridge for another plugin's settings, for server settings, for other API paths, or with control characters or encoded dots in an allowed path (403 from the bridge); get a token (`ApiClient.accessToken()` is empty); open a window; make the parent open anything with forged messages; keep talking after navigating away (its own test).
- **What it can do** (accepted, the same or less than in jellyfin-web, where plugin pages run with the full token): read and change its own settings and its listed extras; show anything inside its named border; ask the parent to open an `http(s)` link, which the admin sees and must confirm; reach the network by WebRTC or DNS prefetch (no CSP directive covers them) with nothing but its own settings and the people list to carry.
- **Open items for the review**: `allow-forms` (needed for plugin forms; `form-action 'none'` stops posting anywhere); the people list given to every plugin page; the `EXTRAS` entries; the iframe `csp` attribute (embedded enforcement, Chrome only) was not added: it makes Chrome refuse to load a page that does not answer with a matching policy, which the dev server's host page does not.

## Review fixes (2026-12-05)

| Finding | Fix | Test |
|---|---|---|
| HIGH-1 tab/CR/LF passed the path check | `canonicalPath`: strict characters, no dot or empty segments, no encoded `. / \`, URL-parser round trip must match; the canonical path is what is sent; TMDb exact; segment-boundary prefixes | `settingsBridge.test.ts` (tab, LF, CR, `%2e%2e`, `%2E`, `%2f`, backslash, `//`, `../../..`, `./`, scheme, space, two `?`); hostile e2e `bridgeTab`, `bridgeNewline`, `bridgeEncoded` |
| MEDIUM-2 a navigated frame kept the bridge | session token in every message, origin must be `null`, a second `ready` or iframe load drops the frame | `bridgeGuard.test.ts`; e2e "a plugin page that navigates its frame away is dropped" |
| MEDIUM-3 plugin content looked like ours | dashed border captioned "Content from <plugin>"; dialog titles and notices start with the plugin's name; links only after a dialog showing host and address; host forwards only trusted clicks | e2e checks the caption and that forged messages open nothing |
| LOW-1 no rate limit | 8 calls in flight, 20 a second (429), one dialog at a time | `bridgeGuard.test.ts` |
| LOW-2 no type checks | `parseHostMessage`/`parseCall` check every field; `EXTRAS` is a Map; height must be finite | `bridgeGuard.test.ts`, `settingsBridge.test.ts` ("__proto__") |
| LOW-3 no repository address counted as official | missing address = third party | `pluginsModel.test.ts` |
| LOW-4 plain-http repositories | new ones must be https; an existing http one gets a "Not secure (http)" badge | `pluginsModel.test.ts`; e2e repositories dialog |
| LOW-5 "no network" overstated | wording above (WebRTC, DNS prefetch, navigation) | — |
| LOW-6 hostile test only under the meta policy | the e2e serves the host's files with `PLUGIN_HOST_CSP` as a header; `server/server.test.ts` checks the server sends it; a test opens the host in a tab of its own under that header and finds origin `null` | e2e and server tests |
| LOW-7 this file overstated the protection | corrected (steps 1, 2, 4–6, the tables and the threat model) | — |

## Catalogue images

Measured on the test server's catalogue (official repository only): 34 packages, 24 with an image, 10 without. All 24 on one host, `repo.jellyfin.org` (the manifest's `/releases/…` addresses redirect to `/files/…` on the same host). 2.3 MB in all, 96 KB on average, largest 294 KB, PNG, no `Cache-Control` from the host.

- **Recommended: allow `https://repo.jellyfin.org` in `img-src`.** One word in `buildCsp`, nothing to run, covers every image of the official catalogue. Our `Referrer-Policy: no-referrer` already keeps the admin's address out of the requests. Images from other repositories are blocked; the catalogue page will show a plain fallback icon for them.
- Later, only if the owner adds outside repositories: a small proxy in `server/` (`/plugin-image?u=`), https only, only hosts of the configured repositories, image types except SVG, 1 MB cap, 5 s timeout, its own cache header. It needs the admin's session to learn the repository list and is an outgoing-request surface (SSRF care), so not worth it for the official catalogue alone.
