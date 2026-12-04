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

## Current state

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
