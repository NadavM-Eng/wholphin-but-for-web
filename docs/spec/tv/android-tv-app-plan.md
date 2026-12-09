# Wholphin Web on Android TV: the app plan

Plan only; nothing here is built until the owner says to start. Written by the Android usage engineer on 2026-12-08,
after a walk with remote keys on a hidden Android TV emulator (Android 16 TV, system WebView 143, 1920x1080) against
the throwaway test server only. Revised the same day for the owner's decision: **Google Play from the start**; no download link. The owner has created a Google Play developer
account.

## For the owner, in one page

**What we make.** A small Android TV app that opens our site full screen and is built for the remote: no cursor, no
browser bar, the remote's buttons go to the site. The site stays the app's content, so most changes reach every TV
without a new version. The app adds the TV parts Google expects from a real TV app: its tile on the TV home screen, the
remote's play and pause buttons, Back to the TV home, pause when you leave, an error screen when the server is down,
and later a "Continue watching" row on the TV home screen.

**What is already proven.** On a test TV (an emulator), a throwaway version did all the main things with the remote:
sign in with Quick Connect, browse, open a film, play it (our own AC-3 sound decoder works inside it), open and close
Settings, search, sign out. It stays signed in between launches. A dozen small remote problems remain on the site
(nothing focused when a screen opens, the play/pause button, Back from Home, and similar); none is large.

**Built for weak TV hardware.** A "TV mode" of the site drops what costs most on a TV: the backdrop picture repainted
on every key press, animations, blurs and the focus zoom, oversized pictures. On a low-end test TV this cut the time
from a key press to the screen from about 60 ms to about 27 ms. Later (release 2), the app can play the video itself
with the TV's own player, like upstream Wholphin: 10-bit and HDR video, Dolby and DTS sound sent straight to the TV or
sound system, and the film's frame rate, so the server converts nothing.

**What Google needs, in order.**
1. Your identity check and a phone check in the Play Console app (you).
2. A privacy policy page on our site, and honest answers about data and content rating (we draft, you confirm).
3. A reviewer account that can sign in (**a decision for you**, see section 5.6).
4. A closed test: **at least 12 people, each with a Google TV or Android TV device, opted in for 14 days in a row.**
5. Google's review and its separate TV quality review.

**Time.** Release 1: about 21 agent-days, which agents can do in parallel in two to three weeks. Then 14 days of closed
test, then Google's reviews (usually days, sometimes longer): realistically **six to eight weeks** to the public store.
Release 2 (the TV's own video player): about 9 more agent-days, after a 2-day trial on a real TV.

**Decisions for you, one at a time:** the app's name (it must differ from upstream's "Wholphin"); which server the
reviewer signs in to; and who the 12 testers are.

## 1. The app: a WebView shell with TV-native parts

TWA and Capacitor were compared in the first version of this plan. TWA brings nothing on TV: Android TV ships without
Chrome (the emulator has no browser at all), so it falls back to a WebView anyway. Capacitor works, but it adds a
framework for what is one screen of code. **The app is a native Android project (Kotlin, Gradle) holding the system
WebView, plus the TV parts in section 2.** Gradle is needed because Google Play only accepts App Bundles (TV-G1).

The app opens one fixed address: our site. Sign-in, servers and accounts stay the site's own, and WebView keeps the
site's storage between launches (checked: the test app was closed and reopened several times and stayed signed in).

### Media in the WebView (checked on the emulator)

| | Result |
|---|---|
| Media Source Extensions (needed by hls.js) | present |
| H.264 in MSE | supported: Big Buck Bunny played directly (DirectPlay), frames and sound decoded |
| HEVC (Main) in MSE | reported supported |
| AC-3 / E-AC-3 in MSE | not supported on the emulator; real TVs may differ |
| WebAssembly (our AC-3/E-AC-3 decoder) | present; the decoder does not need SharedArrayBuffer, which this WebView does not offer (no cross-origin isolation) |
| AC-3 sound decoded by our decoder in the WebView | **works**: the multi-track test film's AC-3 5.1 track played with the video still direct and our decoder making the sound (`ac3 6ch -> 2ch`, FLAC beside the picture, no restarts, frames and sound increasing for 14 s). E-AC-3 not checked (the test server's E-AC-3 film is HEVC 10-bit, which this WebView cannot show) |
| Media Session API (`navigator.mediaSession`) | **absent** in WebView: the remote's media keys come only as key presses (they do arrive); the app must run a native media session (section 2) |
| Autoplay without a tap | works with the shell's setting |

The site needs Chrome 119 or newer. Android TV updates its WebView through the Play Store, but old TVs can be stuck on
an older one: the app checks the WebView version at start and asks the user to update "Android System WebView"
instead of showing a broken page.

## 2. Not "just a website": what makes it a TV app

Google removes apps that only show a website ("webview spam"; minimum functionality policy). Our site is a complete
Jellyfin client, but a reviewer sees a WebView. The app should therefore have native TV parts that a website cannot
have, and meet every TV quality criterion (TV-xx IDs from Google's TV app quality page, read 2026-12-08; its last change
note is May 2026; re-read it before building).

**Native parts the app must have (first release):**

| Part | Why | Criterion |
|---|---|---|
| Leanback launcher entry, 320x180 banner with the app's name in English and Hebrew, 160x160+ icon, made from the existing logo artwork | the tile on the TV home screen; a missing banner means the app is not treated as a TV app | TV-ML, TV-LM, TV-LB, TV-BN |
| Manifest: touchscreen and other phone hardware not required; landscape; `leanback` required (TV only, so phones cannot install it) | runs on every TV | TV-MT, TV-LO |
| A native media session fed by the page (title, artwork, playing or paused, position) | Play/Pause and other remote media keys, Google Assistant voice commands ("pause", "skip 30 seconds"), correct behaviour with sound bars and HDMI-CEC | TV-PP, TV-VC (tier 2), checklist "register a media session" |
| Remote keys routed to the page: Back as the page's Back, Menu as ContextMenu, media keys, the D-pad centre | the site's own Back and menus work; Back on Home with nothing open returns to the TV home screen | TV-DB, TV-DP, TV-PC |
| Menu never the only way in: card menus also open with a long press of OK | Google: the app must not depend on the remote having a Menu button | TV-DM |
| Pause video when the user leaves the app (Home button, input switch); keep the screen awake only while video plays | Google requires video to pause in the background, and the TV's ambient mode must work when nothing plays | TV-NP, TV-BU, TV-BY |
| A native error screen (no network, server down, page failed) with Retry, and a native first screen while the site loads | never a blank page or a Chrome error page | TV-LS, TV-G3 |
| No browser is ever opened: outside links (YouTube trailers, Discover links, licence and version pages, admin plugin pages) open inside the app or are hidden on TV | Google: web content only in WebView, never launch a browser app | TV-WB |
| The TV keyboard for text (already works) and voice input through Android's own speech recognition, so search works without typing | the site's own voice search downloads a speech model, too heavy for a TV | TV-VS (tier 2) |
| Overscan-safe layout: nothing cut at the screen edges | some TVs crop the edges | TV-OV |

**Strong additions (worth doing for the first release, or right after):**

- **"Continue watching" on the Google TV home screen** (the Watch Next / Engage row): the app publishes the user's
  resume list from the site, so a film can be resumed from the TV home screen. This is the clearest sign of a real TV
  app. (TV-EC, tier 1; the Engage SDK needs Google's approval, the older Watch Next API does not.)
- **Global search:** results for the TV's own search box.
- **Memory on low-RAM TVs** (1 GB sticks): measured and within Google's limits (TV-ME); a WebView is heavy, so this
  must be checked on a real low-end device.

**Also in the listing and the review:** at least one unaltered TV screenshot of the current app (TV-G4); everything
reachable with the D-pad (TV-DP); working reviewer sign-in (TV-G5, section 5.6); the description says plainly that it
is a client for the user's own Jellyfin server.

## 3. TV hardware and responsiveness

The owner: the app is for TVs only; a TV is neither a phone nor a computer, and most run on modest hardware. Typical TV sticks and TVs have four small ARM cores, 1.5 to 2 GB of memory (1 GB on the
cheapest), a GPU made for video rather than web pages, and strong hardware video decoders. So the app should spend as
little as possible on drawing and memory, and hand as much as possible of the video to the hardware.

### 3.1 Measured on a low-end emulator profile

A production build of `bcf0eaa` plus the working tree of 2026-12-09 00:00 (it includes other sessions' uncommitted
work: live updates over a Jellyfin WebSocket, Quick Connect changes), in the test shell, test server, Android 16 TV
emulator with 2 cores and then 1 core, 2 GB. Served by `vite preview`, and for the start-up rows by the production
`server.js` (brotli, long cache) as the performance engineer asked; their metric definitions were used (first card =
the first `[data-card-surface] img` loaded and on screen; long tasks = sum of duration − 50 ms; bytes = DevTools wire
bytes). **The emulator is not real hardware:** its cores are desktop cores (faster than a TV's), its GPU is drawn in
software (slower than a TV's) and its video decoders are software. The numbers show where the cost is and what a
change buys; absolute speed must be confirmed on a real TV (the performance engineer has these numbers).

| | 2 cores | 1 core |
|---|---|---|
| **App launch** to the first Home card picture on screen (app and WebView started from nothing, HTTP cache warm; production server) | **2.6–3.5 s** (median 2.8 s; 0.9–1.3 s of it is the app and WebView starting) | 2.5–3.1 s (`vite preview`) |
| **Page load** in a running WebView, cache off (production server; comparable with the performance engineer's desktop cold load: first contentful paint 140 ms, LCP ~1.7 s) | first contentful paint 1.14–1.16 s, first card 1.27–1.38 s, largest paint 2.76–2.83 s, long tasks 0–13 ms | — |
| Cold Home download (production server, wire bytes) | 1.64 MB: scripts 406 KB in 67 requests, images 1,082 KB in 31, API 71 KB in 36 + 36 CORS preflights, fonts 49 KB | same |
| Pictures: pixels loaded / pixels shown | 1.42 | 1.42 |
| Memory: app / WebView renderer (Android PSS) | 90 MB / 130–165 MB (up to 214 MB after more browsing); JS heap 18 MB | same |
| Remote key to painted frame, Home row, **as it is** | 57 ms median, 81 ms p90 | 69 ms, 80 ms p90, 7 long tasks per 8 presses |
| … with "TV mode" styles: no transitions, animations, filters or focus zoom | **45 ms** | **41 ms**, no long tasks |
| … and the backdrop picture switched off | **27 ms** | **26 ms** |
| A held key (20 presses at 60 ms) | 57–60 frames per second, no frame over 50 ms | 54–60 fps |

What it says:
- **The backdrop is the biggest drawing cost.** It changes with every focused card. The site waits 500 ms before
  loading a new one (as upstream does), but it clears the old picture at once (`src/app/shell/backdropService.ts`),
  so every key press repaints the whole screen. Without it a key costs half as much.
- **Transitions, animations, filters and the focus zoom** cost about a fifth (2 cores) to two fifths (1 core) of each
  key press, and all of the long tasks on 1 core.
- **Start-up is bound by loading, not by the CPU** (1 core starts as fast as 2): many small script files and an API
  call pattern where every request first needs a CORS "preflight" round trip, because the site and Jellyfin are on
  different addresses.
- **Pictures are bigger than needed** (42% more pixels than the screen shows) and make up two thirds of the download.
- **Memory is moderate** (about 250 MB in all), but a 1 GB TV ("low-RAM", TV-ME) leaves little room; it grows as rows
  of posters are browsed.

### 3.2 TV mode: what the site does differently on a TV

The app tells the site it runs on a TV (a flag on the page, e.g. `data-tv`). In TV mode:

| Change | Expected gain | Measured? |
|---|---|---|
| No transitions, animations, blurs or filters; a focus look without zoom (a bright border), designed by the designer to keep the upstream look | key to paint −20% to −40%, no long tasks on 1 core | yes (injected styles) |
| Backdrop: keep the old picture until the new one is ready and swap once, never while keys are held; a smaller backdrop (TV width, lower quality); an option to switch it off | key to paint −40% more | yes (backdrop off) |
| Pictures sized for the screen (request sizes in steps that match the TV's card sizes; posters at lower quality) | about a third fewer picture bytes and less decoding memory | estimated from the 1.42 ratio |
| Jellyfin through the site's own address (the server can already pass Jellyfin through), so API calls need no preflight | half the API round trips at start-up | not measured |
| Fewer, larger script files for the TV build; the app shows a native splash at once | faster first screen | not measured |
| Rows loaded as they come into view, picture memory capped, the data cache kept shorter on low-RAM TVs | lower memory on 1 GB TVs | not measured |
| Hide what a TV does not need: the "⋮" buttons, the player's fullscreen button, phone-only parts | less to draw and focus | — |

### 3.3 The remote's feel

- **Focus at once:** every screen focuses its first useful element when it opens (problem 1), and keys pressed while a
  page is still loading are kept and applied when it is ready, so no first press is lost.
- **Media keys** through the native media session (Play/Pause, Fast-forward, Rewind, Next, Previous, Stop); OK pauses
  and resumes while the controls are hidden, if the owner agrees (problem 7).
- **Held keys:** Android TV repeats a held arrow about 20 times a second; the emulator kept up at 55–60 frames per
  second on Home in every variant. Long grids are virtualised already; to be checked on a real TV.
- **Long press OK** opens the same menus as the Menu key (TV-DM).

### 3.4 Video on the TV's own hardware

The WebView decodes through the TV's hardware decoders (Android's MediaCodec), so what plays directly depends on the
TV. On the emulator (software decoders, so a floor, not a ceiling):

| Format | WebView says | Test film played |
|---|---|---|
| H.264 | supported | direct |
| HEVC Main (8-bit), up to 4K | supported, "hardware, smooth" | direct, 3840x2160, no dropped frames |
| HEVC Main10 / HDR10 | not supported (emulator) | **converted by the server** (video profile, HDR) |
| AV1 (8 and 10-bit), VP9 (incl. 10-bit) | supported | direct |
| Dolby Vision | not supported | — |
| MPEG-2 | — | **converted by the server** |
| AAC, Opus, FLAC | supported | direct |
| AC-3, E-AC-3, DTS (in MSE) | not supported | AC-3 played by our own decoder, **downmixed to stereo** |
| HDR screen (`dynamic-range: high`) | no | — |

On a real TV the hardware usually decodes HEVC Main10, HDR10, often Dolby Vision and MPEG-2, and the TV or receiver
decodes Dolby and DTS sound. **A web page cannot use all of that:** a browser never passes sound through to a
receiver (it always decodes to plain audio, so 5.1, Atmos and DTS are lost or must be converted), WebView's HDR support
on TVs is uncertain, and a page cannot switch the TV's refresh rate to the film's (24p films judder on a 60 Hz
picture). Those are exactly the cases where the server would have to convert, against the owner's rule that the server
converts nothing.

**The option: hand the video to a native player (Media3/ExoPlayer), as upstream does.** Three ways:

| | A. WebView plays (today) | B. Native video under our controls (recommended next) | C. Upstream's native player |
|---|---|---|---|
| What | the page's `<video>` | the app plays the stream with Media3 on a hardware video surface; the WebView stays on top, transparent, and keeps our own controls, subtitles, trickplay, chapters and Next Up; the site's player gets a "native" backend that drives it through the bridge (load, play, pause, seek, tracks; events back) | port upstream's Kotlin player and controls (about 10,000 lines: page, view model, overlay, device profile, refresh-rate service); same licence (GPL-2.0) |
| Hardware decoding, HDR10/HLG/Dolby Vision | partly | yes, as far as the TV supports | yes |
| Dolby/DTS sound passed to the TV or receiver (incl. Atmos) | no | yes (Media3 passthrough); FFmpeg decoder for DTS/TrueHD without a receiver, later | yes |
| Refresh rate matched to the film | no | yes (port upstream's `RefreshRateService`, 240 lines) | yes |
| Server conversion needed | for Main10/HDR on some TVs, all surround sound, DTS | almost never | almost never |
| Our player UI | ours | ours (looks the same) | upstream's (a second UI to keep up) |
| Cost | 0 | **about 7 agent-days** (+2 for the FFmpeg sound decoder) | 12–18 agent-days |
| Risks | quality limits above | a transparent WebView over HDR video on weak TVs (drawing cost, brightness of the UI over HDR); keeping two engines' behaviour in step (resume reports, track choice, errors); the app must tell the server what it can decode (port of upstream's device profile, ~1,000 lines); native code for FFmpeg must meet Google's 64-bit/16 KB rules | two player UIs; web player features lost on TV; the largest app and the longest review cycle |

**Recommendation:** release 1 plays in the WebView (it works today, keeps the timeline short and is enough for the
closed test). Prove B with a two-day spike on a real TV as soon as possible (HEVC 10-bit and an E-AC-3 5.1 film to a
receiver, the WebView over HDR video, the frame rate switch), and if it holds, ship B in release 2. C only if B's
overlay turns out unusable on real TVs.

## 4. TV usability now: the walk

Remote keys only (adb key events: arrows, OK, Back, Menu, media keys), in a throwaway test shell on the emulator. A TV
browser (TV Bro) was not walked: none is on the TV image, and installing one is a download. The owner's Settings
problem in TV Bro was reproduced: a TV browser turns the remote's Back into "previous page", and when Settings is the
first page in the browser's history (opened from a link, or after a reload), there is nothing to go back to. In the app
the remote's Back reaches the site as a key and closes Settings every time.

Worked with the remote alone: adding a server (TV keyboard), Quick Connect sign-in (code approved from another device),
the user circle after sign-out (opens the password field with the keyboard up), Home rows, the side menu, a library's
tabs and grid, the Filter menu (Back closes it and returns focus to its button), a detail page's buttons, starting a film
(DirectPlay, ~2 s), the controls (OK shows them with focus on Pause), Back hides the controls then leaves the player with
focus back on Resume, MediaPlay on a detail page starts the film, the CC key opens the subtitle menu, Settings opens
and closes with Back (also its sub-pages), search with the TV keyboard, Sign out.

### Problem list

"Review" marks a problem that Google's TV quality review would reject.

| # | Where the remote gets stuck or feels wrong | Owner | Size |
|---|---|---|---|
| 1 | **Nothing is focused when a screen opens** (server list, user list, Home, detail page, Home after Back from a library). The first press only "wakes" focus; before it, the WebView's own arrow navigation can put focus on things that are not buttons (it landed on a hidden server-name label). Upstream focuses the first item (Play on a detail page). | shell focus (`src/app` spatial navigation, lead) with each page's default | M |
| 2 | **Review (TV-DM).** The Menu key never reaches the page, so card menus and "reverse sort" cannot be reached by remote. The app forwards Menu, and long-press OK must open the same menus. | TV app + `src/ui` cards, `browse` | S |
| 3 | **Review (TV-PP).** Play/Pause, Play and Pause keys do nothing in the player (`ui/keymap.ts` has no case for them; desktop browsers deliver them through the Media Session API, which WebView lacks). Fast-forward, Rewind, Next and Previous are mapped. | playback (+ the app's media session) | S |
| 4 | **Review (TV-DB).** No way back to the TV home screen: Back on Home with nothing open stays in the app. The page tells the app "nothing left to close" and the app finishes (upstream asks before exiting). | TV app + `src/app` Back handling | S |
| 5 | **Review (TV-NP).** Video must pause when the user leaves the app. The app tells the page, the player pauses. | TV app + playback | XS |
| 6 | **Review (TV-WB).** Outside links would open a browser: trailers (YouTube), Discover, the licence and version pages, admin plugin pages. On TV they play inside the app or are hidden. | detail, discover, settings, admin (+ the app blocks browser launches) | S |
| 7 | **Review risk (TV-PC).** Google expects OK to pause and resume playback while the controls are hidden; ours shows the controls (upstream's default; the "one click pause" setting exists, off by default). Decide: TV default on, or keep upstream's. | playback (decision for the owner) | XS |
| 8 | **Every poster shows its "⋮" button** on TV (the WebView reports no hover and no mouse, like a phone): clutter and extra focus stops. Hide in TV mode once long-press OK works (2). | `src/ui` cards (+ the app's TV-mode flag) | S |
| 9 | The sort button says "Right-click or long-press to reverse the order", which a remote cannot do (see 2). | browse | XS |
| 10 | Right arrow inside the one-column Settings list moves up and down between rows instead of doing nothing. | settings / spatial navigation | XS |
| 11 | On "Who's watching?", Right from "Another account" jumps up to the "Change server" link (easy to press by mistake). | sign-in | XS |
| 12 | The password field on the user-circle sign-in has no accessible name. | sign-in | XS |
| 13 | The player's fullscreen button does nothing useful in the app (already full screen). Hide it in TV mode. | playback | XS |
| 14 | **Speed.** Focus moves in ~2 ms, but each key press costs ~100 ms of drawing before the frame shows (a held arrow feels choppy). Script work is small (23 ms over 4 presses); the rest is the browser drawing, and this emulator draws in software, so the number is pessimistic. The page is light (about 700 elements, 40 images, no blur). Needs a measurement on a real TV or stick with the production build, with memory on a low-RAM device (TV-ME). | performance | M (measure first) |
| 15 | Voice: the remote's microphone button and the site's voice search (which downloads a speech model) are not usable on a TV as they are; the app offers Android's speech input to the page. | TV app + search | M |

Not problems: the TV keyboard covers the lower half of the screen and Down moves into it (normal Android TV); Back
closes the keyboard first.

Not checked: a real TV or stick (speed, memory, HDR, AC-3 passthrough, CEC remote keys), Hebrew on TV, Live TV, music,
photos, the admin panel, the Seerr/Request pages (not on the test server).

## 5. Google Play, step by step

### 5.1 Account and identity (the owner)

- **Identity verification** in Play Console: legal name, address, an identity document, a verified phone number and
  e-mail. Publishing is blocked until it passes.
- **Device verification:** new personal accounts must prove access to a real Android phone (Android 10 or newer, not
  rooted) by signing in to the **Play Console mobile app** and tapping Verify; it takes about a minute.
- Before publishing, check in Play Console which developer details the store will show publicly (developer name, and
  whether an address is shown).
- Agents never sign in to the owner's Play Console and never handle its passwords or the identity documents.

### 5.2 App setup in Play Console

- Create the app (name decided by the owner; it must differ from upstream's "Wholphin" and must not suggest it is an
  official Jellyfin app). Category: Video players & editors or Entertainment.
- **Form factors:** add **Android TV** and opt in to the TV review. The app is TV-only (`leanback` required).
- **Target API:** new TV apps must target Android 14 (API 34) or higher; we target the newest. Minimum SDK 31 or lower
  (TV-PS). No native code, so the 64-bit and 16 KB page rules (TV-G6, from 1 August 2026) are met by default.
- **Play App Signing:** Google keeps the app signing key. **The owner creates and keeps the upload key** on their own
  computer (and a backup, e.g. a password manager); it is **never in the repository** and agents never see its password.
  Our build script produces an unsigned App Bundle; the owner signs it with the upload key (or runs a signing step that
  asks for the password locally) and uploads it. If the upload key is lost, Google can reset it through support.

### 5.3 Privacy policy page (hosted by us)

A public page on our site, no sign-in needed, in English and Hebrew (for example `/privacy`), linked from the store
listing and from the app's Settings > About. It says:
- who runs the service (the owner, as the developer named on Play) and how to reach them (a contact address the owner
  chooses; it is published);
- what the app sends where: the user's account name and (with sign-up) e-mail, watch history and progress, favourites,
  requests (Seerr), a device identifier, and the logs a user chooses to send; all to the owner's own server, over HTTPS;
- what is shared with third parties (to be checked by the security and performance engineers: e.g. pictures loaded from
  TMDB through Seerr, YouTube trailers);
- how long it is kept, and **how to delete the account and its data** (see 4.4).

### 5.4 Data safety form and account deletion

Because the owner runs the site and the server, the app's data goes to the developer's own servers and counts as
"collected". Draft answers (the owner confirms each):
- Collected: personal info (name or username; e-mail if sign-up), app activity (watch history, favourites, requests,
  in-app search), device or other IDs (the Jellyfin device ID), app info and performance (only logs the user sends).
- Purpose: app functionality and account management; not advertising, not sold.
- Encrypted in transit: yes. Users can request deletion: yes (below).
- **Account deletion is required if the app lets people create accounts** (the sign-up feature): an in-app path
  ("delete my account") and a web page to request deletion. This is work for the sign-up builder before the first
  release, or sign-up stays off in the TV app.

### 5.5 Content rating and target audience

- IARC questionnaire: the app shows whatever the user's server library holds, so it can show unrestricted films. Answer
  honestly; expect a teen or mature rating rather than "everyone".
- Target audience: adults (18+, or 13+ at least), so the app is not under the Families policy.
- No ads, no purchases, no gambling, no user-to-user chat.

### 5.6 App access for the reviewer (a decision for the owner)

Google needs a working, reusable sign-in with instructions in English (TV-G5); without it the app is rejected. Options:
1. **A demo account on the owner's own server.** Simplest, but a stranger at Google streams the owner's library, and if
   that library holds commercial films, the review sees them (a copyright risk in review). Needs the owner's explicit yes
   (live services rule).
2. **A small, separate demo server** with only free films (the Blender open movies our test server already uses),
   reachable from the internet, with a read-only demo account. Cleanest for the review and the screenshots; needs
   hosting and a security review.
3. Jellyfin's public demo server, added through "Add server". Not under our control and not checked.

Recommendation: option 2. The reviewer instructions then read: open the app, choose the demo server, sign in as the demo
user.

### 5.7 Store listing (English and Hebrew)

- App name, short description (80 characters), full description (4,000), in English and Hebrew. The description states
  that the app is a client for your own Jellyfin server and lists the TV features.
- Graphics: the app icon 512x512, the feature graphic 1024x500, the **TV banner for the listing** (1280x720 as reported
  by a third-party guide; to confirm in Play Console), and **TV screenshots** 16:9, at least 1920x1080, up to eight,
  unaltered and of the current TV app (TV-G4). The in-app launcher banner (320x180) is a separate asset, also in both
  languages.
- Screenshots and graphics show only free films (the Blender open movies), never commercial posters.
- Made from the existing logo artwork; the designer looks at every picture rendered before the owner sees it.

### 5.8 Testing tracks

1. **Internal testing** (no review, up to 100 testers by e-mail): our own checks on the owner's TV, and an early look by
   the owner. Repeat for every build.
2. **Closed testing** (the 14-day test Google requires for new personal accounts): at least **12 testers opted in
   continuously for 14 days**. Developers report that if the count falls below 12, the 14 days start again.
   - The owner makes a Google Group (or an e-mail list in Play Console) and adds the testers.
   - Each tester needs a Google account and a **Google TV or Android TV device** signed in to the Play Store with that
     same account. They join the group, then open the **opt-in link** (a play.google.com/apps/testing link, shown once
     the closed-test release is published) on a phone or computer and accept.
   - Then they install the app from the Play Store on the TV (or from the Play website, choosing their TV).
   - They should actually use it and give feedback: Google's production-access questions ask how the test went.
   - Practical: invite 15 to 20 people, so dropouts do not restart the clock.
3. **Apply for production access** with the answers about the test; then **production review** and the **TV quality
   review** (a separate result; a rejection lists the reasons and we resubmit).

### 5.9 Updates after release

The site updates itself. A new app version is needed only for the native parts (keys, media session, Watch Next,
error screens) or Google's yearly target-API rule. Each goes through the same internal track, then production.

## 6. Estimate

| Work | Owner | Agent-days |
|---|---|---|
| The app: Kotlin/Gradle project, App Bundle build, WebView setup, key routing, TV-mode flag, bridge (leave, version, keep-awake, pause, speech), WebView version check, native loading and error screens, browser launches blocked, banners and icons | Android engineer | 4 |
| Native media session fed by the page (TV-PP, Assistant commands) | Android engineer + playback | 1 |
| "Continue watching" on the TV home screen (Watch Next) | Android engineer | 1.5 |
| Site TV mode: default focus on every screen (1), long-press OK and Menu (2, 9), Back to the TV home (4), hide "⋮" and fullscreen (8, 13) | lead (shell focus), browse, `src/ui` | 2.5 |
| Player: media keys, pause on leave, OK-pauses decision (3, 5, 7) | playback | 0.5 |
| Outside links kept inside or hidden on TV (6) | detail, discover, settings, admin | 0.5 |
| Small navigation fixes (10, 11, 12) | settings, sign-in | 0.5 |
| TV mode, drawing: no transitions, animations, filters or focus zoom; a new TV focus look (designer) (section 3.2) | `src/ui`, `src/theme`, designer | 1.5 |
| TV mode, backdrop: swap once when ready, smaller, can be switched off | lead (`src/app/shell`) | 0.5 |
| TV mode, loading: picture sizes for the TV, Jellyfin through the site's own address (no preflights), larger script files, rows loaded as they come into view, memory caps on low-RAM TVs | lead, server, browse, home | 2 |
| Keys pressed while a page loads are kept and applied (section 3.3) | lead (shell focus) | 0.5 |
| Speed and memory on a real TV and a low-RAM stick, before and after TV mode (14) | performance (needs real devices) | 1.5 |
| End-to-end "TV" test project (960x540, remote keys, TV mode) | Android engineer | 1 |
| Privacy policy page (EN/HE), data-safety and content-rating drafts, what-goes-where check | lead + security + performance | 1 |
| Account deletion path (if sign-up is on) | sign-up builder | 1 |
| Reviewer demo server with free films, if option 2 (plus security review) | lead + security | 1 |
| Store listing: texts EN/HE, icon, feature graphic, TV banner, screenshots | designer + lead | 1 |
| Release work: bundle build script, the owner's signing step, internal track, closed-test release, reviewer instructions | Android engineer + owner | 0.5 |
| **Total, release 1** | | **about 21** |

**Calendar:** two to three weeks of building (agents in parallel; the owner's identity and device checks run
alongside), then the closed test of **14 days** (it can start as soon as the first good build is on the closed track,
while smaller fixes continue), then production access and the reviews (Google says up to seven days; TV review can take
longer). **Six to eight weeks** from the start to the public store, if the 12 testers stay in.

**Release 2: the TV's own video player (option B of section 3.4)**

| Work | Owner | Agent-days |
|---|---|---|
| Trial on a real TV: Media3 under a transparent WebView, HEVC 10-bit and HDR, E-AC-3 5.1 to a receiver, refresh-rate switch | Android engineer (needs the owner's TV) | 2 |
| Native playback in the app: Media3 player, hardware surface, passthrough, refresh-rate matching (from upstream), bridge commands and events | Android engineer | 3 |
| The app's device profile, so the server sends files directly (from upstream's device profile code) | Android engineer + playback | 1.5 |
| The site's player: a "native" backend beside the existing ones; subtitles, trickplay, chapters, Next Up and reports kept in step | playback | 2 |
| Optional: FFmpeg sound decoder for DTS/TrueHD on TVs without a receiver (native code, 64-bit and 16 KB pages) | Android engineer | 2 |
| **Total, release 2** | | **about 9 (11 with FFmpeg)** |

Each new app version goes through the internal track and Google's review again (days, not the 14-day test).

## 7. How this was checked

- Emulator: the Android 16 TV image already on the machine, `-no-window -no-audio`, 2 cores, no DNS (it downloaded
  nothing), media volume 0, low priority, under the heavy-job lock; started only for the walk, the AC-3 check, the
  format check and the speed runs (2 cores and 1 core), and shut down after each.
- Speed: a production build in `shots/out/android/tv-dist` served by `vite preview`, and for start-up by the
  production `server.js` of the performance engineer's newest release folder (on port 8094, their test settings);
  sign-in written the way the performance tools do it (`tools/perf/lib.mjs`), one sign-in per device id per run, signed
  out after each run; three page loads and four app launches on the production server, three launches per profile on
  `vite preview`; key to painted frame by remote key events (median of 8, double animation frame); the "TV mode" styles
  were injected into the page, not built. Bytes were the same under `vite preview` and the production server (scripts
  arrive compressed in both). Raw numbers: `shots/out/android/tv/perf-2core.json`, `perf-1core.json`,
  `start-2core-server.json`, `start-2core-server-launch.json`, `formats.json` (git-ignored).
- Formats: the WebView's own answers (Media Source and Media Capabilities) and about 8 s of each test film in the
  app; the three server conversions (HEVC 10-bit, HDR10, MPEG-2) were left after seconds (the page moved on), and no conversion was
  left running.
- Test app: a throwaway shell built from the SDK's own tools, installed only on the emulator and uninstalled afterwards
  (git-ignored `shots/out/android/tv-shell/`); pictures in `shots/out/android/tv/w/`.
- Server: the throwaway test server only; every helper session and the TV's own session were signed out.
- Google's rules as published on 2026-12-08: the TV app quality page and TV checklist, the Play Console help on the
  closed-test requirement, device verification, target API levels, app access for reviewers and store graphics, and
  the Android Developers post on webview spam. The listing's TV banner size comes from a third-party guide and is marked
  to confirm.
