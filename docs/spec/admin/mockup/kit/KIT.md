# Admin panel mockup: the kit every builder follows

A design canvas shows one "artboard" per admin screen. Each artboard is ONE self-contained file
`shots/out/lead/admin-mock/project/<Name>.dc.html`. The lead already wrote `project/canvas.json` (the list of
all the artboards with their frame sizes), `project/Main.dc.html` (Overview) and `project/User.dc.html` (one
user). READ BOTH MODEL FILES IN FULL FIRST and copy their structure exactly. Nothing is rendered or checked in
a browser: the format fails silently, so follow the rules to the letter.

## Format rules (each one fails silently when broken)

1. Copy the file skeleton from `User.dc.html`: doctype, `<html lang="en">`, the head with its own short
   `<title>` and EXACTLY the line `<script src="./support.js"></script>`, then `<body><x-dc>` … `</x-dc>`,
   then the script block, `</body></html>`.
2. The whole `<helmet>…</helmet>` block is copied VERBATIM from `User.dc.html` (the font link and the full
   `<style>`). Never add, remove or change a rule in it. Anything a screen needs beyond the shared classes is
   an inline `style="…"` on the element.
3. The script block is always exactly:
   `<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":W,"height":H}}'>` + the four-line
   `class Component extends DCLogic { renderVals() { return {}; } }` as in the model, where W and H are the
   artboard's `w` and `h` in `project/canvas.json`. No other script, no state, no handlers.
4. Close every non-void element with an explicit closing tag (also `<path></path>`, `<circle></circle>`,
   `<rect></rect>`, `<option></option>`, `<span></span>`, `<i></i>`). Void elements (`<input>`, `<link>`,
   `<meta>`, `<br>`) are written without a slash. Quote every attribute value; write boolean attributes as
   `checked="checked"`.
5. Never write two opening braces next to each other anywhere in the file (the template language uses them).
6. No `<iframe>`, `<object>`, `<embed>`, no images, no emoji, no external resources. Icons are the inline
   stroke SVGs used in the models (copy them); when you have no icon, use none.
7. Controls are real elements: `<button type="button">`, `<a href>`, `<input>` inside a `<label>`,
   `<select>` inside a `<label>`. Never a clickable div or span. Icon-only buttons get `aria-label`.
   In a `<select>` put the option that should show FIRST (do not use `selected`).
8. Links between screens are plain `<a href="Other.dc.html">` with the exact file name from canvas.json. Style
   the `<a>` itself (`class="bt"`, `class="row"`, `class="chip"`); never put a `<button>` inside an `<a>`.
   Every page has the breadcrumb (`.crumb`) back to `Main.dc.html` and its subject page.
9. A PAGE artboard (everything except dialogs and phone screens) has a fluid root: `<div class="pg">` with the
   rail and `<main class="main">` exactly as in the model; no fixed pixel widths on containers; wide tables sit
   in `<div class="tbl">`; grids use `.grid` or an inline
   `grid-template-columns:repeat(auto-fit,minmax(min(Npx,100%),1fr))`.
10. A DIALOG artboard is `<div class="dlgbg"><div class="dlg" role="dialog" aria-label="…">…</div></div>` (no
    rail, no crumb). Its Cancel is an `<a class="bt out">` back to the page it belongs to.
11. A PHONE artboard (390 wide) is `<div class="pg"><main class="main" style="padding:20px 16px 40px">` with NO
    rail, one column, the same content order as its desktop screen, nothing wider than the screen, no fake
    status bar.

## The look (do not invent another)

Dark Purple theme of Wholphin Web: ground `#15121C`, cards `#1F1B28`, raised `#25202F`, text `#E8DFF0`,
secondary text `#CCC3D9`, accent text and links `#D2BCFF`, strong accent `#7A28FE`, error `#FFB4AB` on dark and
`#93000A` fills. Font Roboto. Use only the shared classes:

- structure: `.pg .rail .main .crumb .h1 .h2 .h3 .sub .card .zone .grid .col .line .sp .end .sep .save .body .flow .wide .toc .pager`
- a setting: `<label class="row"><span class="tx"><span class="lb">Label</span><span class="hp">Help</span></span>CONTROL</label>`
  where CONTROL is `<span class="sw"><input type="checkbox" checked="checked"><span></span></span>` (a switch),
  `<input class="in" type="text|number" value="…">`, or `<select class="in"><option>…</option></select>`.
  A row that only opens something is `<a class="row" href="…">`; a row with buttons is `<div class="row">`.
- checkbox lists: `<label class="ck"><input type="checkbox">Name</label>` inside `<div class="line">`
- buttons: `.bt` (normal), `.bt.pri` (the one main action), `.bt.out` (quiet), `.bt.dng` (destructive),
  `.bt.ic` (icon only). Filters and tabs: `.chip` and `.chip.on`.
- marks: `.bdg`, `.bdg.warn` (needs attention or "Needs restart"), `.bdg.err`, `.bdg.ok`, `.bdg.pri`
- data: `<div class="tbl"><table>…</table></div>`, `.bar` with `<i style="width:42%"></i>`, `.av` (initial),
  `.mono`, `.mut`, `.red`
- long text input: `<textarea class="in">…</textarea>`

## Round 2: what the owner asked for after seeing the first version (these override anything above or below)

1. **Use the width on every monitor.** The app scales its interface with the window, so a 1080p monitor shows a
   page about 1536 wide, a 1440p (2K) monitor about 1707 and a 4K monitor about 2194. Page frames are now 1600
   wide (`$preview` width 1600). Nothing may be capped to a narrow column with dead space beside it.
   - A page with two or more groups of settings is built as
     `<div class="body"><div class="flow"> …cards… </div><nav class="toc" aria-label="On this page"><span class="h3">On this page</span><a class="cur" href="#general">General</a><a href="#storage">Paths and storage</a>…</nav></div>`.
     The cards inside `.flow` arrange themselves in one, two or three columns by the width; every card has an
     `id`, and the `.toc` lists every card in document order (like the headings list beside a documentation
     page). A block that needs the full width (a table, the `.zone`, the `.save` bar, a wide list) gets the extra
     class `wide` and stays inside `.flow`. Do not build your own two-column grids of cards and do not use the old
     `.jump` chips: `.toc` replaces them. `User.dc.html` is the model.
   - A page that is one list or one table (users, devices, activity, logs, the plugin lists) has no `.toc`; the
     list uses the full width.
2. **One toolbar row.** Search, filters and the page's main action sit on ONE row: a `<div class="line">` with the
     search label (`style="flex:1 1 240px;max-width:360px"`), then the filter chips or selects, then the main action
     LAST with `style="margin-inline-start:auto"`. The title is above that row. Never the action on a separate row.
3. **One dropdown look.** Every choice from a list is `<select class="in">` (the shared style draws the same
   arrow with room on its right for all of them). Give each an inline `max-width` of 160px, 260px or 360px. No
   other kind of dropdown.
4. **Controls side by side stand on one line.** Fields and buttons in one row have the same height (44px) and
   their bottom edges align. In a `.line` that mixes a field with a label ABOVE it and a button, add the class
   `end` (`<div class="line end">`). Inside a `.row` put the label and help on the left (`.tx`) and the controls
   on the right in one `<div class="line">`; never a button hanging lower or higher than the field beside it.
   Check every screen for this.
5. **Transcoding is yellow.** A progress bar of a session that is being transcoded is `<div class="bar y">`.
6. **Activity is paged.** The Activity page ends with a `.pager`: a "Rows per page" `<select>` (30 first, then
   60, 90, 120), the text "Page 1 of 716" and Previous / Next buttons. Other long lists keep "Load more".
7. **Plugins are finished screens**, not scaffolding: every view is drawn as the final product, so that only the
   connection to the server is left to build (see the plugin builder's brief).

## Behaviour the mock must show (as drawn states, not scripts)

- **Saving.** Short settings save the moment they change: no Save button on those pages. Long or risky forms
  (User, Library, Transcoding, Network) keep a draft and end with the `.save` bar ("N changes are not saved
  yet" + Discard + Save), as on the User model.
- **Restart.** A setting that takes effect only after a server restart carries
  `<span class="bdg warn">Needs restart</span>` next to its label.
- **Danger.** Destructive actions sit in a `.zone` at the END of the page, never beside a common action, and
  say what happens in one sentence. Where a dialog artboard exists for it, the button is an `<a>` to it.
- **Big lists.** Devices, activity, logs and tasks show a search field, filter chips, grouping, a count line
  ("Showing 25 of 412") and a "Load more" button (Activity is paged instead, see Round 2).
- **Empty and error states** where they matter: one row "Nothing here yet", one inline error with Retry.
- **Text from the server** that cannot be translated (plugin task names) carries `<span class="bdg">from server</span>`.

## Content rules

- Labels and help texts: take the English texts of the stock dashboard from the appendix and page sections of
  `docs/spec/admin/jellyfin-web-dashboard.md`; shorten help texts to one or two plain sentences. Every setting,
  action and dialog field the inventory lists for your screens must appear, unless this kit says it is dropped.
- No filler, no invented statistics, no lorem ipsum, no explanations of the design on the screen. Do not write
  rationale or notes on the artboard.
- Invented data ONLY, from this list. Server: "Home Media", Jellyfin 10.11.11. Users: Alex (administrator),
  Sam, Dana, Robin, Jo, Kids, Guest. Libraries: Movies, Shows, Anime, Music, Home videos. Apps and devices:
  "Wholphin Web · Chrome on Windows", "Wholphin Web · Firefox on Linux", "Wholphin · Android TV",
  "Jellyfin Android TV", "Jellyfin Mobile · Android". Media: Orbital Drift, Detective Moth, The Bakery on Elm
  Street, Big Buck Bunny, Sintel, Cosmos Laundromat, Spring. Plugins: TMDb, OMDb, MusicBrainz, AudioDB, Studio
  Images (bundled), Open Subtitles, Intro Skipper, Playback Reporting, Trakt, LDAP Authentication, Webhook,
  Skin Manager (changes only the stock web client). Paths: `/config`, `/cache`, `/media/movies`,
  `/media/shows`. Addresses: `media.example.com`, `192.0.2.10`. API keys are never shown in full: `a1b2…9f0e`.
  Dates are relative ("2 hours ago", "Yesterday") or 2026-11-2x. Never a real person, a real address or a real
  server detail.

## The structure being mocked (agreed with the owner)

```
Admin (drawer entry, administrators only)
├─ Overview (Main.dc.html)
└─ All admin settings
   ├─ Server (Server.dc.html): General · Paths and storage · Branding · API keys · Restart / Shut down
   ├─ Users (Users.dc.html) → one user (User.dc.html), Add user (DialogAddUser.dc.html)
   ├─ Libraries (Libraries.dc.html) → one library (Library.dc.html), Defaults (LibraryDefaults.dc.html), Add (DialogAddLibrary.dc.html)
   ├─ Playback (Playback.dc.html: Resume + Streaming + Trickplay) → Transcoding (Transcoding.dc.html)
   ├─ Devices and activity: Devices.dc.html (clean up: DialogCleanDevices.dc.html) · Activity.dc.html
   ├─ Plugins (Plugins.dc.html) → one plugin (Plugin.dc.html) → its settings (PluginSettings.dc.html)
   ├─ Maintenance: Tasks.dc.html → Task.dc.html · Backups.dc.html · Logs.dc.html → LogViewer.dc.html
   ├─ Live TV (LiveTv.dc.html)
   └─ Network (Network.dc.html, review: DialogNetworkReview.dc.html)
```

Things the owner's research decided, which the screens must reflect:
- The stock home page's three buttons side by side (Scan, Restart, Shutdown) are split: Scan is on Overview and
  Libraries; Restart and Shut down are the last block of Server, in a `.zone`.
- One bar per physical disk with the paths on it listed under the bar (not one bar per path); the server
  version shown once.
- A user is one page with groups (the User model), not four tabs. Adding a user is a short dialog (name,
  password, access to all libraries or a choice), then the user page opens.
- A library is one page with groups, not a dialog with an embedded editor.
- Display, Metadata and NFO settings are one page: Defaults for all libraries.
- Resume, Streaming and Trickplay are one page (Playback); Transcoding is its own long page that shows only the
  fields that apply to the chosen hardware acceleration, with a jump list.
- Devices are grouped by user and app, with "Clean up old devices" (preview of what will be removed, never the
  device in use). API keys are masked with Reveal and Copy.
- Activity has filters (All, People, System, Alerts), a user filter, a date floor and search.
- Scheduled tasks: built-in tasks have translated names; tasks added by plugins carry the "from server" mark;
  grouped by category, with search; one task opens its page with its triggers.
- Logs: server logs listed; transcode logs folded into one row per day; the viewer opens at the end of the
  file with search-in-file, Copy and Download.
- Plugins: tabs Installed / Catalog / Repositories as chips; a plugin that only changes the stock web client
  carries the mark "Stock web client only". Plugin settings are shown in THREE ways on one artboard, as three
  cards: (1) "Simple editor": the plugin's saved settings as plain fields; (2) "The plugin's own page": a
  framed area (draw it as a bordered placeholder box with the text "The plugin's own settings page is shown
  here, served by the Jellyfin server", no iframe); (3) "Open in the stock dashboard" as a link button.
- Network is guarded: a draft, a "Review changes" step (dialog) that lists the changed fields and warnings
  (HTTPS on without a certificate, remote access off, both IP versions off), and a note that a wrong value can
  lock the admin out.
- Live TV always exists; with no tuner it says "Not set up" and still offers Add tuner / Add provider.
