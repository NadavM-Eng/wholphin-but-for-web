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

## Overnight run 2026-12-08 (reports go to the lead)

- **Request content (Seerr inside Wholphin)**
  - Generator: `gen/requests.mjs`; boards `R-*` (14) on the canvas row "Request content (Seerr inside Wholphin)".
  - Strings: `gen/requests-strings.json` (`web_request_*`, English + Hebrew).
  - Flow: one page with a search field (300 ms, no button), All/Films/Shows, then "Your requests" or the results.
  - A row has one status and at most one button.
  - A film is requested in one press, with Undo; a show opens the seasons dialog (locked seasons are greyed); 4K only with rights.
  - Not linked: an inline Connect with the Jellyfin password.
  - It uses the C3 look; the lead has been asked to confirm that look may extend beyond the Calendar.
- **Sign in / welcome (backlog C9)**
  - Generator: `gen/login.mjs`; boards `L-A-*` (profile circles, TV-like) and `L-B-*` (split page with a user list).
  - Strings: `gen/login-strings.json`.
  - The page frame in `gen/calendar.mjs` takes `bare: true` (no rail).
  - The C3 kit is exported from `gen/calendar3.mjs` for other generators; it writes boards only when run directly.
- Renders run at below-normal priority: `cmd //c "start /belownormal /wait /b node gen\fit-render.mjs …"`.
- The sweep runs against the throwaway server 8097 only, without the playback scenes (they transcode).
- **Load rule (lead, 2026-12-08):** one heavy job at a time (a crawl or a render batch, not both), at low priority. Crawl only the throwaway test servers, never a real Jellyfin.
- **Live pages (only if the maintainer allows):** look-only. Use only tabs I open, and close them afterwards; never sign out, never type passwords, no media playback.
  - Real names and posters stay out of committed files; pictures go only in git-ignored `shots/out`.
- **Canvas rule:** every design is its own labelled row (title1 note about 300 above the row; rows start at max(y+h)+420). Keep earlier rows and mark superseded ones in their note. Before publishing, read the live `project/canvas.json` (the page saves it itself), merge into it, and publish with mode patch on the live version. Tell the lead each row's name.
- **Sign in, revised** (`gen/signin2.mjs`, boards `SI-*`, strings `gen/signin-strings.json`): approach A on every device, with 3 and 28 people. The L-* row is marked superseded.
- **Sign-up and approval** (`gen/register.mjs`; boards `RG-*` for the public screens and `RA-*` for the admin side; strings `gen/register-strings.json`, `web_signup_*`). Two canvas rows: "Sign-up and approval (registration)" and "…: the admin side".
  - A status card on the sign-in page.
  - The TV shows a QR code and the address instead of a form.
  - The language choice at the top of the form switches the form.
  - The admin "Waiting for approval" panel sits on Users. The preset picker stays hidden until presets exist.
  - Admin phone boards: delete the `<nav class="dr">` (its inline display beats the 700px media query) and add a menu button.
- **Statistics** (`gen/stats.mjs`, boards `ST-*`, strings `gen/stats-strings.json`, `web_stats_*`), canvas row "Statistics (admin)". One page:
  - tiles; one requests table whose filter chips cover proposals 2 and 3; a "People and their requests" table;
  - states: no Seerr rights (Jellyfin-only), loading, empty.
  - The drawer gets a Statistics item after Devices and activity.
  - Since then, builders added a tile rule (colour by slot, red for trouble, a corner arrow on tiles that act, commit 08ebfc2). The ST tiles predate it, so the builder should apply that rule.
- **Sweep row** (`gen/sweep-row.py`, boards `SW-1..3`, pictures in `project/sweep/`), canvas row "UI sweep, 2026-12-08". Each card shows the before picture, the proposed fix and the place in the code, plus a green "may be fixed since" note naming a later commit.
  - The local renderer writes its HTML into `render/`, so pictures referenced as `sweep/x.png` must also be copied into `render/sweep/`.

## Calendar look: rules (2026-12-07; the Calendar page only)

- Scope (decision, 2026-12-07): these rules are the Calendar's look. They may spread to the rest of the app later; that is not decided, so don't apply them elsewhere without asking.
- **No rounded corners on the Calendar** (decision). Buttons, markers, bubbles, menus, highlighted rows and colour marks are all rectangular.
- **No source names on the Calendar.** Sonarr and Radarr never appear (decision).
- **Calendar buttons are outlined rectangles,** without the grey pill fill: 40px high, a 1px #4A4456 border (`--c-surface-variant`), transparent inside. Hover uses the app's light surface with dark text. Previous and next are joined as one pair.
- **Measure alignment, don't eyeball it.** `gen/measure.mjs <render name>` prints the box centre of each `data-m` element, and a PIL pass over the picture checks the glyph ink. In the C3 header every box is 40 high and centred at y 36. The capitals of the title, the labels and the clock are centred at y 35; the 14px labels needed 2px of top padding to match the 28px title.
- C3-A was approved on 2026-12-07.
- Builder hand-off (2026-12-07). `gen/calendar3.mjs` also draws `C3-Controls`, `C3-Week`, `C3-Day`, `C3-Popups`, `C3-States` and the six `C3-Phone-*` / `C3-Rtl-*` boards (canvas row "Calendar C3: details for the builder", y 34100).
  - The spec is `gen/CALENDAR-SPEC.md`, copied to `docs/spec/design/calendar.md` at the lead's request. Edit the copy in `gen/` first, then copy it again.
  - Open question: keep the Posters and Grid layouts? Until answered, build List only.
- Hebrew (decision, 2026-12-07).
  - One string table, `HS` in `gen/calendar3.mjs`, draws the Hebrew boards and is written to `gen/calendar-he.json`, from which the spec's table is made. Add a string there, never only on a board.
  - Boards: `C3-Rtl-Desktop-Month` (week from Sunday), `C3-Rtl-Popups`, `C3-Rtl-Filters`; the existing `C3-Rtl-Month` and `C3-Rtl-Agenda` (week from Monday, the server setting) now carry Hebrew legends and labels.
  - Rules learnt:
    - A title from the server (Hebrew or English, in either page language) needs `dir="auto"`, its ellipsis on that element, and a physical alignment from the page (`.tl`: left, or right under `[dir=rtl]`). `text-align: match-parent` computes to `start` in Chromium (measured 2026-12-07), so it can't be used.
    - Board `C3-Mixed-Titles` shows these cases (invented Hebrew titles).
- List is the only calendar layout (maintainer, 2026-12-07); the view menus have no Layout group.
    - Codes and times go in `<bdi dir="ltr">`.
    - The play triangle never mirrors.
    - Hebrew plurals are one, two and other.

## Calendar for the main app (2026-12-07)

- 2026-12-07, decision: direction A "quiet text" (`gen/calendar2.mjs` C2-A-*), redrawn as `gen/calendar3.mjs` → `C3-A-Month` and `C3-A-Agenda` (canvas row y 32310). Within A:
  - no source;
  - square corners everywhere;
  - outlined buttons;
  - square colour marks;
  - a square today marker.
  States, pop-ups and phone boards will be redone in this look after C3 is approved. The older C- and C2-B boards are kept for comparison.

- Task via the lead: a release Calendar page in the MAIN app's look (not the admin D style), from the Jellyfin Enhanced plugin's calendar. Data facts are in `docs/spec/08-calendar-jellyfin-enhanced.md`.
- Generator: `gen/calendar.mjs` has its own main-app kit (rail, pills, tabs, chips, entries, dialogs; Purple tokens, M3 type, focus = hover = light surface, cards get the 3dp ring). Boards: `C-Month`, `C-Week`, `C-Day`, `C-Agenda`, `C-Posters`, `C-Grid`, `C-Filters`, `C-Details`, `C-Controls`, `CP-Popups`, `C-States`, `C-Entry`, and 390-wide `C-Phone-Month`, `C-Phone-Agenda`, `C-Rtl-Month`, `C-Rtl-Agenda`, `C-Phone-Filters`, `C-Phone-Details`. Canvas rows "Calendar (main app)" (y 26150) and "… phone and Hebrew" (y 28682). Run `node gen/fit-render.mjs` on all of them after regenerating.
- Main-app pages keep the app's pill buttons (the no-pill rule is admin only).
- Decisions made, waiting for approval:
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
  - The plugin's default view is Agenda; the boards don't change that. Its display modes list, cards and backdrop are our List, Posters and Grid.
  - Licence: the plugin is GPL-3.0, so nothing is taken from its CSS, icons or wording. All icons are our own drawings.

## Current state

- 2026-12-05, details phase (decision):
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
  - Tables (decision): no group or day headings inside a table. A grouping becomes a sortable column (Category, Date), every header sorts, and the panel head carries a Columns menu. This is applied to M-Tasks, M-Logs and M-Backups. In `gen/pages3.mjs` the pieces are `sortTh` and `colsBtn`.
  - Sample data, changelogs included, uses only invented names and handles.
  - People picker (lead, 2026-12-05, decision): no "Clear" and no "None". "All people" is a toggle (all, then nobody, then all) with a dash when the choice is partial; "Select these N" stays for search matches.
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

- **A2 approved on 2026-11-29**, to be built by the lead; the approval was passed to the lead the same day. Approved version: `A2.dc.html` sha256 starting `e489b691`. The page was approved as drawn and the open points were not answered one by one (converted parts under "Transcoding", no "transcodes go here", line grey, one-line cells centred): build them as drawn, and do not treat them as separately decided.
- Link to an artboard as `<canvas url>#artboard-<name>` (for example `#artboard-A2`). `#artifact-A2` is wrong.
- `A2.dc.html` is the approved design (A with two wide bottom columns, one line per row, details on hover). It uses 30/38, 18/26 and 16/22 and is published (picture `render/a2.png`; the 28/16/14 version is `render/a2-28-16-14.png`; before the time and controls were aligned, `render/a2-before-time-align.png`; Now playing at 1920 wide, `render/a2-now-playing-1920.png`). At these sizes the drawer is 240 wide, session buttons are 32px, and two things changed that were not commented on: the converted parts sit on a second line UNDER "Transcoding" (they no longer fit beside it), and the Movies attention row lost "transcodes go here".
- Nothing of the new look is built in the app; the app still shows the card look.

## Unverified

- Behaviour in the real canvas runtime: pointer and focus handlers, the 0.3 s hover, the 5 s timers, `<sc-for>` wrappers inside lists.
- Phone width and right-to-left were never rendered.
- Native `title` tooltips (used for hover details) do not show on touch; the real page needs a tap target.
- 2026-12-08: the sign-in revision was approved: the sign-in revision (SI-*) with one change: the wordmark reads "Wholphin Web" (O-1), Latin letters in Hebrew too (`dir="ltr"`, `white-space:nowrap`). Changed in gen/signin2.mjs and gen/register.mjs (RG-* share the header); fits beside the clock at 360px. 
- 2026-12-08: "Sign-up, answers" (answers in registration-plan.md section 10): new generator gen/register2.mjs writes SU-* (public) and SA-* (admin); gen/register.mjs stays as history of RG-*/RA-* and now writes register-strings.v1.json, while register2 writes register-strings.json. Decisions: no email field (SU-Email-Later shows the later state); password any length, empty allowed after our own warning dialog (SU-Password-Empty, Hebrew too); Approve starts with nothing ticked and the Approve button stays off until a library is ticked (SA-Approve vs SA-Approve-Ticked), no preset picker, no "same as"; sign-ups start closed (SU-Closed, SA-Closed, SA-More switch off); no "Show on the sign-in screen" box. 
- 2026-12-08: "Forgot password" (password-reset-plan.md section 9 answers): gen/reset.mjs writes FP-* (person) and FA-* (admin) plus reset-strings.json (web_reset_*). It copies helpers from register2.mjs rather than importing it (register2 draws on import). Decisions: one screen leads with Quick Connect (big code, three numbered steps, waiting line, "New code"), "Ask for a new password" below; the request asks only name and "who are you, and how can they reach you", no phone code; the new-password fields carry autocomplete="new-password" plus a hidden username field; the empty-password warning adds a TV-PIN box; rejection text is the same for every reason; admin reset rows carry a gold key tag in the shared waiting list, with "No account" and "Administrator" rows that offer only Reject; "This device before" is shown as information only. 
- 2026-12-08: "Flowcharts" rows (FL-1 to FL-10): gen/flow-kit.mjs is a small grid engine (CW 330, RH 175; boxes = screens, diamonds = choices, rounded = start/end/other chart, dashed gold = open question, dotted = note; status by stroke: green live, gold built, dashed lilac planned, dotted cyan proposal; c.bus() fans one decision to a row). Charts in gen/flows.mjs; avoid crossings by moving nodes, not by routing tricks; notes stay unattached. ; sent to the sign-up and authentication developer for a fact check.
- 2026-12-08: the flowcharts are also the test plan (decision). flow-kit.mjs numbers steps by declaration order (3.4) and arrows by source plus letter (3.4a); boxes take o.b (board to compare with) and o.x (expected result); open questions are numbered Q1.. across flows; writeChecklist() writes gen/flows-checklist.md from the same data, so never edit that file by hand. 
- 2026-12-08: the flowchart questions Q1 to Q11 were answered (registration-plan.md). c.q(..., answer) turns a gold box into a green "ANSWERED" box with the answer; the checklist lists answers. New boards AN-* come from gen/reset.mjs (locked account, "No answer yet", "Link expired", renamed name; strings web_account_locked, web_signup_no_answer_*, web_link_expired_*, web_signup_renamed in reset-strings.json). SA-More gained "Wrong passwords before an account locks: Never" and "Asking again after a rejection: Any time"; SA-Waiting and FA-Waiting gained a "Send new link" row. Q12 (who gets a circle) stays open. 
- 2026-12-08: status page (keeper owns it). My static mock (gen/status-mock.mjs, notes folder status-page/) was built in with changes: full page width (decision: use the full width), "Needs you" beside "Since you looked", project cards list each feature in progress. Future status-page drafts: use the full width.
- 2026-12-08: language switch rule (sign-up developer, accepted): the English/עברית pair stays left to right in every page (English left, עברית right), the pair sits at the start edge; never mirror it. Other languages follow English.
- 2026-12-08: nav drawer Quick Connect item (decision): bottom footer, order Admin, Quick Connect, Settings (non-admins: Quick Connect, Settings); also in admin mode; no divider; icon = filled 24dp Material "qr_code" inline SVG like AdminIcon.
- 2026-12-08: drawer footer (Admin, Quick Connect, Settings) is sticky at the drawer bottom; only the list above scrolls; hairline on top only while content scrolls under; below ~420px drawer height the footer scrolls with the list.
- 2026-12-08: page language switch (decision): top row, end side before the clock (desktop, tablet, TV); on phones it replaces the clock; globe icon before the pair, hidden below 380px; 36 high (48 on TV); the sign-up form has no own Language field any more (request language = page language). signin2.mjs and register2.mjs have langPair().
- 2026-12-08: Quick Connect pop-up as built: top end under the clock (accepted over my bottom corner), calm-notice family (3px start edge, radius 12). Asked for: "Says it is" line kept, six-slot look on one input (3+3), Not me start / Approve end, timer in the title row, wrong code keeps digits, warning under the field, code LTR in Hebrew.
- 2026-12-08: the globe beside the language switch was dropped ; boards updated.
- 2026-12-08: Quick Connect dialog redrawn (decision): QC-* from gen/qc-dialog.mjs. Two parts side by side (type a code at the start, QR at the end, hairline with "or"), stacked on phones; square buttons, footer with quiet "Use name and password" and "Close". Phone after scan: one tap, a "one tap not possible" card that states the rule (the server gives no reason), done. 
- 2026-12-09: Hebrew device labels start with a Hebrew word ("דפדפן Chrome בטלוויזיה") so both straight quotes touch Hebrew; no italic in Hebrew (fake slant), italic stays in English.
- 2026-12-09: picture guides for new users (GD-* from gen/guides.mjs):
  - Format: one action per step; picture = a drawn screen (invented content) cropped around the target, everything else dimmed, a yellow #F5D76E ring and a tap dot.
  - Buttons: sentence 24, buttons 60, Next on the reading side.
  - "Show me where" opens the real screen with the same ring plus a bubble.
  - TV steps: a small whole TV, then a zoomed crop.
  - WhatsApp: 1080×1350 pictures, one per step.
  - Guide 6 shows screens in the other language (the person's app is still in it) and quotes labels in <bdi>.
  - "Help" drawer item and "Need help?" link are proposals.
- 2026-12-09: default and per-person settings (ST-* from gen/settings-admin.mjs):
  - Source chips: Built-in grey, Your default lilac, Set by you gold #DAB440, X's choice green #9BE3AE; each is focusable with our own tooltip.
  - Admin edits wait in a gold save bar; changed rows get a gold start edge.
  - App rows: a gold shield mark (administrator) or a blue device mark (only on this device) after the title.
  - Per-row menu (Only on this device, Reset to default) from "more", right-click or long-press; a bottom sheet on phones.
  - Move notice: a bottom snackbar with no timeout.
  - Defaults page asks "Who gets it?" (never chose / everyone) per change.
  - Presets apply to one person at a time.

- 2026-12-09: guide 5 redrawn to the real phone player strip (Controller.tsx phone: mute | prev rew play ff next | fullscreen ⋮); subtitles go via ⋮ More sheet (MoreSheet.tsx), so the guide has 8 steps. Tall phones: picture grows with width, spare height goes between sentence and buttons.
- 2026-12-09: guide 3 step 5 button is "אישור / Approve" (web_quick_connect_approve), not "Connect the device". Phone sign-in: "Need help?" sits under the page content (top row has no room); accepted. After any guides.mjs change, re-run shots/out/android/scratch/snapshot-drawn.mjs (copies drawings into tools/help/drawn-screens.mjs).
