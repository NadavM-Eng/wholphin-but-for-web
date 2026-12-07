# Designer's notes

Read first in every task; update after every task. No private data here (this file is tracked).

## Where things are

- Working folder (git-ignored): `shots/out/lead/admin-mock2/`. Artboards in `project/*.dc.html`, the index in `project/canvas.json`, rendered pictures in `render/`, research in `RESEARCH.md`, the canvas links in `CANVAS.md` (local; links: `shots/out/lead/admin-mock2/CANVAS.md`).
- Render script: `shots/out/lead/admin-mock2/dcrender/render.mjs` (check it is the latest version; move it to `tools/design/` when next touched). It runs the component's `renderVals()` in Node, resolves the bindings, `<sc-if>` and `<sc-for>` to static HTML, and takes a full-page picture at 1440 wide with headless muted Edge. Open states are rendered by starting the component in that state. It is not the canvas runtime: handlers, live hover and timers are not exercised.
- Format rules: `docs/spec/admin/mockup/kit/KIT.md`. The approved 33-screen card mockup of the whole admin panel is in `docs/spec/admin/mockup/` (its look is rejected, its content inventory is still valid).
- Publishing to the canvas is done with the Artifact tool: the canvas's `url`, `root` = the working folder, `file_path` = the artboard, and `project/canvas.json` in `files` when the index changes. Re-read the published `project/canvas.json` before changing the index. Boards that reviewers should click need `"is_interactive": true`.

## Design decisions (admin dashboard, all 2026-11-29)

- Goal: simple yet informative. Version A (no cards) is the base: very informative, but too much text. Allowed levers: rearrange, show less, better colours or font.
- Rejected: uniform rounded cards full of lists (the look built in the app); A with its four narrow bottom columns (a wall of small text); "A calmer" (one line per item with big gaps, worse than A); dashboard C (picture tiles, tinted attention band, dot timeline). Chosen: A2, then D (charts style).
- The card direction B is kept only as a possible TV interface later.
- Buttons: quiet text buttons, only Restart filled. Pill or bubble buttons were rejected. Since 2026-12-04 (rule passed on by the lead) there are no pills at all: filled buttons have 4px corners, and danger actions (Restart, Shut down, Remove, Delete) are red text buttons inside their red strip. Round shapes are kept only for icon-only buttons.
- Saving (2026-12-04, from the lead; the admin developer may adjust it): every settings page keeps a draft and shows the same sticky Save/Discard bar, and a gold dot marks each changed field. This replaces "short settings save as you change".
- Side menu: the app's own Wholphin menu in its admin form (Back to media, Overview, nine subjects, Settings).
- Now playing: controls (Pause, Stop, Message) under the timeline, on one line with the times, same size; they must not make the row taller. The times and controls sit at the same height as the second line of the other columns (decided 2026-11-29). Built as: every two-line column is 26px + 2px gap + 22px; the bar is centred in the first line (4px, 11px above and below), the times line is 22px high and the 32px buttons overflow it evenly, so the row stays 83px. "Transcoding" and its parts use the same two lines. One-line cells ("Direct play", "Nothing playing", "Signed in, idle") stay centred in the row; not reviewed separately. The transcoding bar has two layers: gold underneath, accent on top. The converted parts are written beside "Transcoding" ("Transcoding · Video, File format"); the full reasons appear after a 0.3 s hover, in the same sentence-plus-table format, never as a drop-down. Titles are links to the item's page.
- No "fullest disk" figure at the top (Needs attention covers it). "Media volumes" is its own section with "Manage volumes" beside the heading.
- Quick actions with Customise (the user chooses and orders them).
- One-line notices close by themselves after 5 seconds. Dialogs do not time out.
- Mockup elements should be clickable so reviewers can see dialogs and panels.
- Type: three sizes only for the whole page. First 28 / 16 / 14, then each size was raised by 2px: 30 / 18 / 16. Font: Roboto, the app's own.
- Lines: higher-contrast lines were requested; a bright line under every row then added to the noise. Current: few lines, a mid grey (#7A7485, at least 3.5:1), rows separated by space. Not yet confirmed as final.

- 2026-12-04: when an example is asked for, build it fast and show it. No colour-blindness or palette checks, no research, no long analysis first. Still render once and look before showing.

## Calendar look: owner's rules (2026-12-07; the Calendar page only)

- Scope (owner, 2026-12-07): these rules are the Calendar's look. They may spread to the rest of the app later; that is not decided, so don't apply them elsewhere without asking.
- **No rounded corners on the Calendar** (owner's rule). Buttons, markers, bubbles, menus, highlighted rows and colour marks are all rectangular.
- **No source names on the Calendar.** Sonarr and Radarr never appear (owner's rule: the user does not need to know the source).
- **Calendar buttons are outlined rectangles,** without the grey pill fill: 40px high, a 1px #4A4456 border (`--c-surface-variant`), transparent inside. Hover uses the app's light surface with dark text. Previous and next are joined as one pair.
- **Measure alignment, don't eyeball it.** `gen/measure.mjs <render name>` prints the box centre of each `data-m` element, and a PIL pass over the picture checks the glyph ink. In the C3 header every box is 40 high and centred at y 36. The capitals of the title, the labels and the clock are centred at y 35; the 14px labels needed 2px of top padding to match the 28px title.
- C3-A was approved by the owner on 2026-12-07.
- Builder hand-off (2026-12-07). `gen/calendar3.mjs` also draws `C3-Controls`, `C3-Week`, `C3-Day`, `C3-Popups`, `C3-States` and the six `C3-Phone-*` / `C3-Rtl-*` boards (canvas row "Calendar C3: details for the builder", y 34100).
  - The spec is `gen/CALENDAR-SPEC.md`, copied to `docs/spec/design/calendar.md` at the lead's request. Edit the copy in `gen/` first, then copy it again.
  - Open question for the owner: keep the Posters and Grid layouts? Until answered, build List only.
- Hebrew must work well (owner, 2026-12-07).
  - One string table, `HS` in `gen/calendar3.mjs`, draws the Hebrew boards and is written to `gen/calendar-he.json`, from which the spec's table is made. Add a string there, never only on a board.
  - Boards: `C3-Rtl-Desktop-Month` (week from Sunday), `C3-Rtl-Popups`, `C3-Rtl-Filters`; the existing `C3-Rtl-Month` and `C3-Rtl-Agenda` (week from Monday, the server setting) now carry Hebrew legends and labels.
  - Rules learnt:
    - A title from the server (Hebrew or English, in either page language) needs `dir="auto"`, its ellipsis on that element, and a physical alignment from the page (`.tl`: left, or right under `[dir=rtl]`). `text-align: match-parent` computes to `start` in Chromium (measured 2026-12-07), so it can't be used.
    - Board `C3-Mixed-Titles` shows these cases (invented Hebrew titles).
- List is the only calendar layout (owner, 2026-12-07); the view menus have no Layout group.
    - Codes and times go in `<bdi dir="ltr">`.
    - The play triangle never mirrors.
    - Hebrew plurals are one, two and other.

## Calendar for the main app (2026-12-07)

- 2026-12-07, owner's choice: direction A "quiet text" (`gen/calendar2.mjs` C2-A-*), redrawn as `gen/calendar3.mjs` → `C3-A-Month` and `C3-A-Agenda` (canvas row y 32310). Within A:
  - no source;
  - square corners everywhere;
  - outlined buttons;
  - square colour marks;
  - a square today marker.
  States, pop-ups and phone boards will be redone in this look after the owner approves C3. The older C- and C2-B boards are kept for comparison.

- Owner's task via the lead: a release Calendar page in the MAIN app's look (not the admin D style), from the Jellyfin Enhanced plugin's calendar. Data facts are in `docs/spec/08-calendar-jellyfin-enhanced.md`.
- Generator: `gen/calendar.mjs` has its own main-app kit (rail, pills, tabs, chips, entries, dialogs; Purple tokens, M3 type, focus = hover = light surface, cards get the 3dp ring). Boards: `C-Month`, `C-Week`, `C-Day`, `C-Agenda`, `C-Posters`, `C-Grid`, `C-Filters`, `C-Details`, `C-Controls`, `CP-Popups`, `C-States`, `C-Entry`, and 390-wide `C-Phone-Month`, `C-Phone-Agenda`, `C-Rtl-Month`, `C-Rtl-Agenda`, `C-Phone-Filters`, `C-Phone-Details`. Canvas rows "Calendar (main app)" (y 26150) and "… phone and Hebrew" (y 28682). Run `node gen/fit-render.mjs` on all of them after regenerating.
- Main-app pages keep the app's pill buttons (the no-pill rule is admin only).
- Decisions made, waiting for the owner:
  - Type colour plus icon (never colour alone), coloured edge on the start side: Episode violet TV, Cinema amber ticket, Digital blue screen, Physical teal disc.
  - Green play button = in the library (`hasFile`). Bell = requested. Warning = late (aired, no file). Unmonitored = faded with a dashed edge, hidden unless switched on.
  - Films have a date and no time: they sit under "All day" first in Day and Week.
  - Layouts: Posters = 2:3 cards in the week columns; Grid = one row per day of 16:9 cards, like the Home rows. Agenda is always a list.
  - Filters is a pop-up from a Filters button with a count. Match is a segmented OR/AND, with NOT as a separate toggle and a sentence saying what is shown. Release-type chips, "Available" and "My requests" (from our own Seerr client), and switches for Collapse episodes and Show unmonitored. Active filters also show as removable chips under the header.
  - Details is the app's dialog (28 corners) with Play, Go to show / Go to film and Request. Request appears only when Seerr is set up and the title is not in the library, not requested and not followed by Sonarr or Radarr.
  - The month title opens a month and year picker. Right-click gives the same actions.
  - Phone: compact month with coloured dots and the chosen day's list under it. Filters and details are bottom sheets, and the layout choice moves into the filter sheet. In Hebrew the week still starts on Monday (the plugin's server setting) and times are 24-hour.
  - Drawer: Calendar is a pinnable item after Discover, shown only when the add-on is there and switched on. A Home row "Coming up this week" is optional and off by default.
  - States: loading, empty month, filters hide everything, error, one source failed, add-on missing, nothing connected, and an admin variant with "Open add-on settings". One failed source is a small notice above the calendar that doesn't block it ("Couldn't reach one source"), not a full error page. The add-on-missing page is reached only through a direct link, because the drawer item is hidden.
  - "My requests" is disabled, with our own bubble giving the reason, when the account isn't linked to Seerr.
  - The plugin's default view is Agenda; the boards don't change that. Its display modes list, cards and backdrop are our List, Posters and Grid (the owner's words are kept as labels).
  - Licence: the plugin is GPL-3.0, so nothing is taken from its CSS, icons or wording. All icons are our own drawings.

## Current state

- 2026-12-05, details phase (owner's request: every element drawn, so the developer need not guess):
  - **Generators.**
    - `gen/kit.mjs` holds the shared pieces and is imported by `gen/pages.mjs`.
    - `gen/components.mjs` draws the components sheet: `K-Controls`, `K-Popups`, `K-Dialogs`, `K-Tables` (canvas row y 9330). It exports its helpers (btn, field, select, dlg, …) and writes only when run directly.
    - `gen/subscreens.mjs` draws the dialogs of the built pages: `S-Overview-Users`, `S-Server-Libraries`, `S-Devices-Playback` (row y 13920).
    - `gen/crops.mjs <names>` cuts tall renders into 1440×1300 pieces under `render/crop/`. Look at those, not the whole board.
  - **Rules fixed on the sheet:**
    - every pop-up uses one surface (#2A2433), a 1px line, 4px corners and a shadow;
    - our own tooltips replace the native `title` bubble;
    - focus is a 2px #A071F8 ring with a 2px offset;
    - dialogs are #1F1B28 with 8px corners, the page dimmed to 60%, title on the start side, buttons on the end side;
    - toasts are dark, never white.
  - Group 3 is done (published 2026-12-05): `gen/pages3.mjs` draws the M-, N- and L- boards plus `S-Maintenance-Network` and `S-LiveTv` (rows y 18540 and y 20440).
    - The "Needs restart" mark is now a small warn-coloured ↻ icon with a tooltip (kit `row` option `badge`), explained once at the top of the page.
    - Sheets start at 600 high so `fit-render` can only grow them.
  - Group 4 (Plugins) was published 2026-12-05 from `tools/admin/RESEARCH-PLUGINS-AND-REMAINING.md`. `gen/plugins.mjs` draws the PL- boards and `S-Plugins` (row y 23220).
    - Plugin settings: the plugin's own page runs in a sealed frame, with its fields drawn in our controls. "Open in the server's dashboard" is always there, and raw JSON sits behind "Advanced".
    - There is no settings area while a plugin waits for a restart, has failed or is not for this server.
    - Third-party installs need a tick before the button works. Built-in plugins keep a greyed Uninstall that gives the reason.
  - Tables (owner, 2026-12-05: spreadsheet-like): no group or day headings inside a table. A grouping becomes a sortable column (Category, Date), every header sorts, and the panel head carries a Columns menu. This is applied to M-Tasks, M-Logs and M-Backups. In `gen/pages3.mjs` the pieces are `sortTh` and `colsBtn`.
  - Sample data, changelogs included, uses only invented names and handles.
  - People picker (lead, 2026-12-05, owner's decision): no "Clear" and no "None". "All people" is a toggle (all, then nobody, then all) with a dash when the choice is partial; "Select these N" stays for search matches.
  - Network shows the address the panel uses, and shows in plain view (warn colour, under the label, kit `row` option `risk`) what each risky field can break.

- 2026-12-04: Devices and activity and Playback are drawn as eight boards on the canvas row "Admin pages in the D style: Devices and activity, Playback" (y 6820). The boards are `P-Activity` (drop-down open), `P-Activity-busy`, `P-Activity-person` (what Sam watched, with how far each play got), `P-Devices`, `P-Device`, `P-CleanDevices`, `P-Playback` and `P-Transcoding` (higher-contrast mode with the hardware drop-down open).
  - The activity log is one list grouped by day, with filters for period, person, device and type.
  - Devices is a flat table sorted by last use, not grouped by person as in the old inventory.
  - The conventions the lead passed on are applied to all P-boards:
    - our own drop-down (a button and a pop-up list, with a purple outline on hover, focus and open);
    - row highlights 8px beyond the content (`.fr`, `.ur`);
    - panel headings and their links on one baseline;
    - the clock in its own column, with the top bar padded 104px at its end;
    - higher contrast as a `page(…, hc = true)` option, which brightens secondary text and lines and puts separators between rows.
  - `gen/pages.before-conventions.mjs` is the generator before these conventions.

- 2026-12-04: D was chosen as the admin direction; the admin developer builds it. The Users, Server and Libraries pages are drawn in D's language as eight boards on the canvas row "Admin pages in the D style" (y 4600). The boards are `P-Users`, `P-Users-busy` (412 users), `P-User` (Sam: settings and permissions, draft with Save bar), `P-AddUser` (dialog), `P-Server`, `P-Libraries`, `P-Libraries-busy` (9 libraries) and `P-Library` (Shows: folders and options). They are generated by `gen/pages.mjs`; `node gen/fit-render.mjs <names>` renders each board and fits its height. Pictures: `render/p-*.png`. Rules used:
  - Tiles only where real headline numbers exist; none on Server.
  - Settings are one line each, with help text in the hover title; a gold dot marks a changed field.
  - Destructive actions sit in red boxes at the end; the Save bar is sticky.
  - The 400-user list scrolls at a fixed height with "30 of 412 shown · Show 30 more"; charts cap at 5 or 6 rows with "+N more".
  `P-AddLibrary` (dialog) and `P-LibraryDefaults` were added to the row on 2026-12-04, with design choices made by the designer. Regenerating with `gen/pages.mjs` rewrites every P-board at 820 high, so always run `fit-render` on all of them afterwards.

- `Charts.dc.html` (canvas board "D · Charts style, from your picture (option)", top row right of B): an optional alternative to A2 from a reference dashboard picture (kept locally in `ref/`), built 2026-12-04. It keeps the reference's logic: filter bar on top, four solid colour tiles (icon + big number + caption), then panels of charts in rows of different widths. It is generated by `gen/charts.mjs`; edit the generator, then run it. Picture: `render/charts.png`. D was liked on 2026-12-04, with the question of how it handles big numbers. `Charts-busy.dc.html` ("D · busy server", right of D) comes from the same generator. Its sample is 30 streams, 18.5k plays and 57 failed sign-ins. Tiles shorten big numbers (18.5k) on one line. Now playing above about 5 streams becomes a summary line with coloured dots as its legend, then a fixed-height (262px) list of one-line rows that scrolls (transcoding first, paused last). Libraries are capped at 5 rows ("+4 more libraries") and volumes at 4 ("+3 more volumes"). Chart axes follow the largest value. In D, the time line now reads "08:44 / 12:10 · Transcoding · Video, File format" without being cut off.

- **A2 approved by the project owner on 2026-11-29**, to be built by the lead; the approval was passed to the lead the same day. Approved version: `A2.dc.html` sha256 starting `e489b691` (canvas version id in `CANVAS.md`, local). The page was approved as drawn and the open points were not answered one by one (converted parts under "Transcoding", no "transcodes go here", line grey, one-line cells centred): build them as drawn, and do not treat them as separately decided.
- Link to an artboard as `<canvas url>#artboard-<name>` (for example `#artboard-A2`). `#artifact-A2` is wrong.
- `A2.dc.html` is the approved design (A with two wide bottom columns, one line per row, details on hover). It uses 30/38, 18/26 and 16/22 and is published (picture `render/a2.png`; the 28/16/14 version is `render/a2-28-16-14.png`; before the time and controls were aligned, `render/a2-before-time-align.png`; Now playing at 1920 wide, `render/a2-now-playing-1920.png`). At these sizes the drawer is 240 wide, session buttons are 32px, and two things changed that were not commented on: the converted parts sit on a second line UNDER "Transcoding" (they no longer fit beside it), and the Movies attention row lost "transcodes go here".
- Nothing of the new look is built in the app; the app still shows the card look.

## Unverified

- Behaviour in the real canvas runtime: pointer and focus handlers, the 0.3 s hover, the 5 s timers, `<sc-for>` wrappers inside lists.
- Phone width and right-to-left were never rendered.
- Native `title` tooltips (used for hover details) do not show on touch; the real page needs a tap target.
