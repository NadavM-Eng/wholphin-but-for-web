# Calendar page: design spec for the builder (C3-A, approved 2026-12-07)

The owner approved C3-A "Quiet text" on 2026-12-07. This file is what to build from. The boards are on the design canvas, on the rows "Calendar: A · Quiet text, third draft" and "Calendar C3: details for the builder":

- C3-A-Month
- C3-A-Agenda
- C3-Week
- C3-Day
- C3-Controls
- C3-Popups
- C3-States
- C3-Phone-Month
- C3-Phone-Agenda
- C3-Rtl-Month
- C3-Rtl-Agenda
- C3-Phone-Filters
- C3-Phone-Details

The data side is in `docs/spec/08-calendar-jellyfin-enhanced.md`. Sizes are in dp (1px in our CSS = 1dp; the interface scale applies), and all sample data on the boards is invented.

## Owner's rules for this page

1. **Square corners everywhere on the Calendar page.** This covers buttons, markers, bubbles, menus, dialogs, sheets, rows and colour marks. It is the Calendar's look only. It may spread to the rest of the app later, but that has not been decided, so don't change shared components: give the Calendar its own classes.
2. **Never show a source.** The words Sonarr, Radarr and Shoko never appear, and errors don't name them either.
3. **No grey pill buttons.** Calendar buttons are outlined rectangles; the only filled button is Play, in `--c-primary`.

## Colours

Use the existing tokens wherever one exists.

| Use | Token |
|---|---|
| Page | `--c-surface` (#15121C) |
| Dialog, phone sheet | `--c-surface-1` |
| Pop-up, menu, bubble, notice | `--c-surface-3` |
| Button outline, pop-up border, menu divider | `--c-surface-variant` (#4A4456) |
| Text | `--c-on-surface` |
| Secondary text (times, episode names, captions) | `--c-on-surface-variant` |
| Hover and focus surface / text on it | `--c-inverse-surface` / `--c-inverse-on-surface` |
| Today marker, Play button, checkbox on, filter count, chosen menu item's check, text links, "Now" line | `--c-primary` / `--c-on-primary` |
| OR / AND chosen | `--c-secondary-container` |
| Keyboard focus ring | `--c-border` |
| "Late" | `--c-error` |

These are new tokens, to add in the Calendar's CSS module (not in the theme file) unless the lead decides otherwise:

| Token | Value | Use |
|---|---|---|
| `--cal-line` | #2E2938 | Hairlines between days, weeks and sections (`1PX`) |
| `--cal-pressed` | #CFC5DB | Pressed surface (buttons, rows, menu items) |
| `--cal-available` | #93DBA4 | The small play mark and "In your library" text |
| `--cal-notice` | #FFE08A | The icon of the "Some releases couldn't be loaded" notice; its border is this colour at 45%, its fill at 7% |
| `--cal-mark-episode` | #B9A0FF | Episode |
| `--cal-mark-cinema` | #F2B661 | Cinema release |
| `--cal-mark-digital` | #74B9FF | Digital release |
| `--cal-mark-physical` | #58D3BC | Physical release |

The four type colours are the same in every theme. They appear only as 8×8 squares (6×6 in the phone grid). The legend under the grid names them, so colour is never the only cue.

## Type

These are the existing classes from `src/theme/typography.css`.

| Element | Class | Notes |
|---|---|---|
| Page title ("December 2026", "Dec 7 – 13, 2026", "Monday, December 7") | `t-headlineMedium` | Line height overridden to 40px so it centres with the 40px buttons |
| Phone title, empty/error headings | `t-titleLarge` | Phone title also at line height 40 |
| Button labels, menu-free labels, "Today" next to the marker | `t-labelLarge` | Labels get 2px top padding (see Alignment) |
| Entry line, Agenda/Day secondary text, menus, bubble body | `t-bodyMedium` | |
| Agenda title of a release | `t-bodyLarge` | |
| Day view title of a release | `t-titleMedium` | |
| Week view: release title | `t-titleSmall` | Its time and episode lines are `t-bodySmall` |
| Weekday names, captions, "Today" label in the cell, filter section labels | `t-labelMedium` | |
| "N more", legend, bubble meta line | `t-bodySmall` | |

## Header (Month, Week, Day, Agenda)

All items sit on one row 40 high, with `align-items: center`, 16 below the top of the page and 16 above the grid.

From the start side:

- the previous/next pair: two 40×40 buttons sharing one border (the second has a −1px start margin);
- 20 gap, then the title;
- 20 gap, then **Today**.

On the end side:

- the view button ("Month ▾");
- 8 gap, then the filter button;
- 96 of end padding, which keeps the app clock clear.

The clock sits at top 16, height 40, so it shares the same centre line.

Measured on the approved render:

- every box is 40 high, centred at y 36;
- the capitals of the title, the labels and the clock are centred at y 35, and the icons at 35.5;
- getting there took 2px of top padding on the 14px labels (`padding-top: 2px` with `box-sizing: border-box`), because the 14px text otherwise sits 1px higher than the 28px title.

**Buttons:**

| Property | Value |
|---|---|
| Height | 40 (36 inside the filter panel's OR/AND, 32 for small ones in notices) |
| Side padding | 14 (icon-only buttons: 40 wide, no padding) |
| Border | 1px `--c-surface-variant`; background transparent |
| Gap between icon and label | 8 |
| Icon size | 20 (16 inside labelled buttons) |

The filter button with filters on widens to show the count in an 18×18 `--c-primary` square (`t-labelMedium`), with 10 side padding and a 6 gap.

## States: every interactive element

| State | Look |
|---|---|
| Rest | As above |
| Hover | Background `--c-inverse-surface`, text `--c-inverse-on-surface`, border the same as the background. 120 ms linear colour change, no movement, no scale. |
| Keyboard focus (`:focus-visible`) | The hover look plus `outline: 2px solid var(--c-border); outline-offset: 2px` |
| Pressed (`:active`) | Background and border `--cal-pressed`, dark text |
| Open (view button, filter button while their pop-up is up) | The hover look, kept; the chevron points up |
| Disabled | Text at 38% `--c-on-surface`, border at 50% `--c-surface-variant`; no hover; `aria-disabled` |

The same states apply to entry lines, Agenda and Day rows, menu items, filter rows and the "N more" link: they have no border, and the rest is transparent.

## Month

- **Weekday header:** `t-labelMedium`, 12 side padding, 8 below.
- **The grid:** 7 equal columns. Each week row has a `1PX --cal-line` top border, every cell except the first has a `1PX --cal-line` start border, and a closing line runs under the last row. No cell backgrounds.
- **A cell:** minimum height 132, padding 8 12 10. Inside, in order:
  - The day row, 28 high with 4 below. The number is `t-titleSmall` in `--c-on-surface-variant`. It is a link to Day view: its hover and focus look is a light 28-high box around the number.
  - Today is a 28×28 `--c-primary` square with the number in `--c-on-primary`, followed by "Today" (`t-labelMedium`, `--c-primary`) 8 to the end.
  - Then the entry lines, 2 apart. At most **4 lines**: when a day has more than 4 releases, show the first 4 in time order (all-day first), then "**N more**" (`t-bodySmall`, 22 high). It opens the day list pop-up.
  - A week row is as tall as its tallest cell, so a row with a full day grows to about 176. There is no inner scrolling.
- **Days outside the month:** shown at 40% opacity, with their releases.
- **Entry line:** 24 high, 6 side padding (the hover box bleeds 6 past the text with −6 margins). It holds:
  - the 8×8 type mark;
  - an 8 gap;
  - the title, `t-bodyMedium`, cut with an ellipsis;
  - at most one end mark, pushed to the end:

  | End mark | When | How |
  |---|---|---|
  | Play mark | `hasFile` | 12px triangle, `--cal-available` |
  | "Late" | aired at least 24 h ago and not `hasFile` | `t-labelMedium` in `--c-error` |
  | Bell | the person requested it in Seerr | 13px, `--c-primary` |
  | Count + chevron | collapsed group | "4" + down chevron, `--c-on-surface-variant` |

  On hover the end mark turns `--c-inverse-on-surface`.
- **Unmonitored** releases (only when "Show unmonitored" is ticked) show at 50% opacity with a hollow mark: a 1.5px inset outline in the type colour.
- **Collapsed group:** several episodes of one show on one day. The line shows the show's title and the count. Clicking the chevron opens the episodes underneath, each indented 20: "S01E01 · The Bell" and so on. A group has no play mark; its episodes do.
- **Legend:** under the grid, 20 gaps, `t-bodySmall` in `--c-on-surface-variant`. It shows the four type marks plus the play mark for "In your library".

## Week

- **The columns:** 7 columns with a `1PX --cal-line` start border on all but the first, a `1PX` line above and below, and a minimum height of 520.
- **Column head:** the weekday, then the day number (or the today marker), then "Today"; 28 high, with 8 below.
- **Each release, two or three lines:**
  1. The mark and the title (`t-titleSmall`), with the end mark.
  2. The time and the episode code ("9:00 PM · S01E01") or "All day · Cinema release" (`t-bodySmall`, indented 16).
  3. The episode name (or TBA) for episodes.
- Order: all-day releases first, then by time. The hover box is the whole release, with 6 8 padding.

## Day

- **The list:** at most 980 wide. All-day releases come first, then a `--cal-line` separator, then the timed ones.
- **A row:** minimum 56 high, padding 10, items aligned to the top. It has:
  - the time column, 84 wide, `t-bodyLarge`, secondary colour;
  - the mark;
  - the title (`t-titleMedium`), with the episode line ("S03E05 · The Lantern Room") or "Film · 2026" under it;
  - the type column, 150 wide;
  - the Play column, 80 wide: "▶ Play" in `--cal-available` (`t-labelLarge`) when `hasFile`.
- **Now line:** after the last release before the current time. It is `1PX --c-primary` across, with "Now 8:00 PM" (`t-labelMedium`, `--c-primary`) in the time column. It is shown on today only.

## Agenda

- **The range:** 30 days from the anchor. Empty days are skipped. The list is at most 980 wide.
- **A day block:** a `1PX --cal-line` top border and 14 padding above and below. It has:
  - the date column, 56 wide, with the weekday (`t-labelMedium`) over a 40×40 number (`t-titleLarge`); today is the 40×40 `--c-primary` square;
  - a 28 gap;
  - the rows.
- **A row:** minimum 44, padding 6 10. It has:
  - the time, 76 wide, `t-bodyMedium`, secondary colour;
  - the mark;
  - the title (`t-bodyLarge`), followed on the same line by the episode code and name, or the release type for films (`t-bodyMedium`, secondary);
  - at the end, "▶ Play" in `--cal-available` when `hasFile`.
- The plugin's default view is Agenda; keep the person's last choice per user.

## Pop-ups and dialogs (C3-Popups)

All of them close on Escape or a click outside, and focus returns to what opened them.

- **Every pop-up:** `--c-surface-3`, a `1PX --c-surface-variant` border, `box-shadow: 0 12px 32px rgb(0 0 0 / 55%)`, square corners.
- **Hover bubble:**
  - 260 wide, padding 12 14.
  - It holds the title (`t-titleSmall`), then "S01E01 · Departure" (`t-bodyMedium`, secondary), then the mark and "Episode · Wed, Dec 9 · 9:00 PM" (`t-bodySmall`). For a title in the library, a green "In your library" line follows.
  - It shows after 400 ms of hover or keyboard focus, 6 below the line and start-aligned, and hides 100 ms after leaving.
  - There is no bubble on touch: a tap opens the details.
  - It never says the source.
- **"N more" day list:** 300 wide, padding 12 16, opened under the cell. It has:
  - a head with the day marker, "Monday, December 7" and a 32×32 close button;
  - every entry line;
  - an "Open in Day view" text link.
- **View menu:**
  - 220 wide, opened 4 under the button, end-aligned. Rows are 40 high with 16 side padding: an 18-wide check slot, the label, and the shortcut key at the end in secondary colour.
  - It lists Day (D), Week (W), Month (M) and Agenda (A).
  - **List is the only layout** (owner, 2026-12-07). There is no Layout group and no Posters or Grid; the plugin's `calendarDisplayMode` is ignored.
- **Right-click menu** (long-press on touch): 300 wide. It has:
  - a caption with the title and the episode code;
  - Play, Details, Go to show, Go to episode;
  - a divider, then Request.
  - Actions that don't apply stay visible but disabled, with the reason in the label ("Request (already in your library)").
- **Filter panel:**
  - 380 wide, padding 16 20, gaps 14, opened 4 under the filter button, end-aligned.
  - **Changes apply at once**: there is no Apply button, and the button's count updates as you tick.
  - It holds, in order:
    1. the head: "Filters" (`t-titleMedium`) with a "Clear all" text link;
    2. **Match**: an OR · any / AND · all pair of 36-high square buttons (the chosen one in `--c-secondary-container`; AND is disabled with fewer than two ticks), plus a "NOT · hide these" checkbox;
    3. a sentence that says in words what is shown ("Shows releases that are an Episode or a Digital release.");
    4. **Release type**: four checkbox rows, each with its mark;
    5. **Status**: "In your library" and "My requests";
    6. a line, then the "Collapse episodes" (on by default) and "Show unmonitored" (off) checkboxes;
    7. a line, then "21 of 34 releases this month".
  - A checkbox row is 36 high. The checkbox is 18×18 with a 2px #958DA5 border; when ticked it is a `--c-primary` fill with a dark check.
  - **"My requests"** is disabled when the account isn't linked to Seerr. Our bubble then says "Your account isn't linked to Seerr yet, so your requests can't be shown here." The plugin's request call answers 404 in that case; our own Seerr client can be used instead.
  - All choices are kept per user.
- **Details dialog:**
  - 720 wide on `--c-surface-1`, with a 1PX border, and the page behind dimmed to 60% black.
  - Padding 24, with a 2:3 poster at 150×225 and a 24 gap.
  - It holds:
    - the title (`t-headlineSmall`);
    - the episode line or "2026 · Film" (`t-titleMedium`, secondary);
    - the type mark and name, plus "In your library" (green) or "Requested" (`--c-primary`);
    - the date and time in the person's own time zone (`t-bodyLarge`), with a note under it ("Your time · aired 4 hours ago", or "Films have a date, no time" for films);
    - the overview (`t-bodyMedium`, secondary);
    - the buttons, 8 apart.
  - **Buttons:**

    | Button | Shown when |
    |---|---|
    | **Play** (filled `--c-primary`) | Only with `hasFile` |
    | **Go to show** / **Go to film** | Always |
    | **Request** (plus-in-square icon, the same as the Request content page; the bell only marks "Requested") | Only when Seerr is set up and the title isn't in the library and isn't requested; after sending it becomes a disabled "✓ Requested" |

    Close is a 40×40 borderless icon button at top end, 12 from the edges.
- **Notice after Request:** 440 wide, minimum 48 high, at the bottom start, 24 from the edges. It shows a green check, "Requested "The Winter Ledger".", and an Undo button. It closes after 5 seconds.

## States (C3-States)

The header stays in every state. Messages sit start-aligned in the calendar area, 40 from the start: a 28px icon, a `t-titleLarge` heading, a `t-bodyMedium` line in secondary colour, and buttons. No source names. Nothing tells a normal user to change server settings.

| State | Look |
|---|---|
| **Loading** | Only after 300 ms: the grid lines with faint bars, and a thin moving line in `--c-primary` along the top of the grid |
| **Empty month** | "Nothing scheduled in January" / "No episodes or films are due this month." with [Next month] [Back to today] |
| **Filters hide everything** | "Nothing matches these filters" plus a sentence saying which combination ("No release this month is both a Physical release and in your library."), with [Clear filters] (filled) [Edit filters] |
| **Error** | "Couldn't load the calendar" / "The server didn't answer. Check the connection and try again.", with [Try again] (filled), icon in `--c-error` |
| **One source failed** (`errors[]` not empty, but events came back) | A notice above the grid that doesn't block it: "Some releases couldn't be loaded." with [Try again] and a dismiss ×. The rest of the calendar shows normally. |
| **Add-on missing** | Only reachable through an old link, because the menu item is hidden: "The calendar isn't available on this server" / "It needs an add-on on the server. Ask whoever runs your server if you would like it." with [Go to Home] |
| **Add-on present, nothing connected** | "The calendar isn't set up yet" / "There is nothing to show until the server's administrator connects it." with [Go to Home]. An administrator instead sees "Connect a TV or film service in the add-on's settings to fill this calendar." with [Open add-on settings] (filled) and [Go to Home]. |

## Widths

| Width | Layout |
|---|---|
| **≥ 1100** | As drawn at 1440: 7 columns, up to 4 lines per cell. |
| **700 – 1099** | The same layout. Cells cap at **3** lines plus "N more"; the legend wraps; the Week view's third line (episode name) is dropped; the header stays on one row. |
| **< 700 (phone)** | The phone layout below. |

## Phone (< 700; drawn at 390)

- **The header**, under the app's top bar, has two rows:
  - the prev/next pair, the title (`t-titleLarge`, line height 40) and Today;
  - the view button, and the filter button at the end.
- **Month:**
  - A compact grid with a 1PX line above and below and 6 padding.
  - Weekday letters (`t-labelMedium`).
  - Cells 50 high, each with the number in a 30×30 box (today is the `--c-primary` square) over up to three 6×6 type marks; a 4th mark is hollow and means "more".
  - Under the grid: the chosen day's heading ("Today · Monday, December 7", in `--c-primary` for today), then its releases as rows.
- **A row** (Month and Agenda): padding 8 10, items aligned to the top. It has:
  - the time, 64 wide (44 in Hebrew), `t-bodySmall`;
  - the mark;
  - the title (`t-titleSmall`) over the episode line (`t-bodySmall`);
  - the 16px green play mark at the end when `hasFile`.
- **Agenda:** day blocks with a 1PX top line and a `t-titleSmall` heading. Today and tomorrow are named.
- **Filters** become a bottom sheet:
  - `--c-surface-1` with a 1PX top border and a 32×4 grab bar;
  - the same content as the desktop panel;
  - at the bottom, a full-width 48-high filled button "Show 21 releases" that closes the sheet.
- **Phone title:** the Day view's title uses the short date ("Tue, Dec 8"; in Hebrew "יום ג׳, 8 בדצמ׳") so it never truncates. Week and Agenda use their short ranges, as drawn. (Found in the 2026-12-08 sweep.)
- **Notice on the phone:** the "Requested …" notice sits 8 above the top of an open bottom sheet, or appears when the sheet closes. It never covers the sheet's buttons. (Found in the 2026-12-08 sweep.)
- **Details** become a bottom sheet: an 88×132 poster beside the title, episode line and type, then the time, the overview, and full-width 48-high buttons (Play filled, Go to show outlined).

## Right to left (Hebrew)

- Use logical properties only: the start side becomes the right.
- The prev/next arrows mirror (`scaleX(-1)` under `[dir=rtl]`). The previous button stays at the start.
- Times use the locale's clock (24-hour in Hebrew), set with `dir="ltr"` on the time element.
- Episode codes, ranges and times are left-to-right isolates (`<bdi dir="ltr">`).
- Titles can be in either language in either page language; see the next section.
- The first day of the week comes from the plugin's `CalendarFirstDayOfWeek` when the server sends it, otherwise from the locale (Sunday for Hebrew). See the Hebrew section.

## Titles in either language (board C3-Mixed-Titles)

Show and film titles, episode names and overviews come from the server in whatever language the library uses. In this project that can be Hebrew in the English interface or English in the Hebrew one. They follow one rule; everything we write ourselves follows the page language.

1. **Own direction.** Every title, episode name and overview is its own element with `dir="auto"`: its direction comes from its first strong letter.
2. **Aligned to the page, not to itself.** Give that element a physical alignment taken from the page: `text-align: left` when the page is left to right, `text-align: right` when it is right to left (for example `:root[dir='rtl'] .calTitle { text-align: right }`).
   - Do not use `text-align: start`: on a `dir="auto"` element it follows the title's own direction, so a Hebrew title in an English page would line up on the right.
   - Do not rely on `text-align: match-parent`. Measured in headless Edge (Chromium), 2026-12-07, it computes to `start`; only `-webkit-match-parent` works there.
3. **Where the ellipsis falls:** at the end of the title, in the title's own direction, so its beginning always stays readable.
   - A long Hebrew title in the English page keeps its right-hand beginning and is cut on the left ("…הסיפור הארוך מאוד של").
   - A long English title in the Hebrew page is cut on the right ("The Last Cartographer of …").
   - Put the ellipsis on the `dir="auto"` element itself (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0`), never on a wrapper in the page direction: that cuts the beginning of an opposite-direction title.
4. **Marks stay with the page.** The type mark is on the page's start side and the end mark (play, "Late", bell, group count) on the page's end side, whatever the title's direction.
5. **Code and name.** "S02E03 · הגאות" is two isolates: the code (`dir="ltr"`) and the name (`dir="auto"`). Their order follows the page: the code comes first in reading order, so it is on the left in English and on the right in Hebrew.
6. **Bubble and details.** The title line, the episode name and the overview use the same rule (the details heading too). The type, the date, "In your library" and the buttons are ours and stay in the page language.
7. **Sorting** is by time, never by title, so mixed scripts never change the order of a day.

## Where it lives

- **The menu item:** a "Calendar" item in the drawer, after Discover, with a calendar icon. It shows only when the plugin answers on `/JellyfinEnhanced/version` and `public-config.CalendarPageEnabled` is true. People can hide or move it like the other pinned items.
- **Home:** the optional "Coming up this week" Home row from C-Entry is not part of the C3 approval; leave it out unless the owner asks.

## Things the builder should not guess

- **Time zone:** episodes are real instants, shown in the person's zone. Films are dates only: rebuild them from the first 10 characters as a local date. See the data spec.
- **Hover timing:** the bubble shows after 400 ms and hides 100 ms after leaving; colour changes take 120 ms linear; there are no other animations. With reduced motion, the loading line stands still.
- **Keyboard:**
  - Tab reaches every control and every entry.
  - The arrow keys move between days in Month (spatial navigation via `data-focusable`).
  - Enter opens details; Shift+F10 or the Menu key opens the right-click menu.
  - D, W, M and A switch the view when no field has focus; T goes to today.
- **Strings:** use the wording on the boards. New strings take `web_calendar_*` keys in `src/i18n/extra/en.json`.

## Hebrew

The Hebrew boards are:

- C3-Rtl-Desktop-Month (1440, week from Sunday);
- C3-Rtl-Popups (bubble, "N more", view menu, right-click menu, filter panel, details for an episode and a film, notice, states);
- C3-Rtl-Month and C3-Rtl-Agenda (390, week from Monday, the server setting);
- C3-Rtl-Filters (390, the filter sheet).

### Direction rules

**Mirrored by the page direction:**

- The layout follows the start and end sides. In Hebrew:
  - the rail and the start of every row are on the right;
  - the clock, the view button and the filter button are on the left;
  - pop-ups open aligned to their button's end edge, which is the left in Hebrew.
- The previous and next arrows flip (`scaleX(-1)` under `[dir=rtl]`). "Previous" stays at the start, the right in Hebrew.
- The arrow in "Go to show" / "Go to film" flips.

**Following start and end, not flipped:**

- The coloured type mark sits on the start side of a line, before the title (on the right in Hebrew).
- The end mark (play mark, "Late", bell, group count) sits on the end side (on the left in Hebrew).

**Never mirrored:**

- The play triangle always points right, as in every media player.
- Check marks, the bell, the filter icon, the warning and the close cross are not mirrored.
- The chevron of the view button and of a collapsed group points down, or up when open.

### Mixed text

- **Show and film titles stay in English** (from the server) inside Hebrew lines.
  - In a line of their own (an entry line or a row title), follow "Titles in either language" above: `dir="auto"` plus a physical alignment from the page. The title keeps its own direction, so the ellipsis cuts its end ("The Last Cartograp…", not "…ast Cartographer"), and it still lines up on the page's start side.
  - Inside a Hebrew sentence (the notice, the bubble), wrap it in `<bdi>`.
- **Episode codes, ranges and times stay left to right.** S01E01, S01E01–E04, 21:00 and 2026 go in `<bdi dir="ltr">` (or an element with `dir="ltr"`), so the dash and colon never reorder.
- **A code next to a name** ("S01E10 · Low Tide") is two isolated pieces joined by " · ". In Hebrew it reads right to left: the code first on the right, then the name.

### Dates and times

- **Clock:** 24-hour in Hebrew (`Intl.DateTimeFormat('he', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })`), including the app clock (20:00).
- **Month title:** "דצמבר 2026" (`{ month: 'long', year: 'numeric' }`).
- **Full date:** "יום רביעי, 9 בדצמבר" (`{ weekday: 'long', day: 'numeric', month: 'long' }`).
- **Short date in the Agenda range:** "7 בדצמ׳ – 5 בינו׳" (`{ day: 'numeric', month: 'short' }`, joined with an en dash between spaces).
- **Weekday headers:**
  - desktop Month uses the long names (ראשון … שבת);
  - the phone grid uses the narrow form with geresh (א׳ … ש׳).
  - Take both from `Intl` with `weekday: 'long'` / `'narrow'`. Hebrew's narrow form is "א׳" style; check it, and fall back to these exact letters if a browser returns plain letters.
- **First day of the week:**
  - use the plugin's `CalendarFirstDayOfWeek` when the server sends it;
  - otherwise use the locale's own first day (`Intl.Locale('he').weekInfo.firstDay`, which is Sunday for Hebrew; fall back to Sunday for `he` and `ar`, Monday otherwise).
  - C3-Rtl-Desktop-Month shows the Sunday start; the phone boards show Monday from the server setting.

### Plurals

Hebrew uses i18next's plural forms one, two and other. Write them as `_one`, `_two` and `_other` keys:

| Item | one | two | other |
|---|---|---|---|
| "N more" | עוד אחד | עוד שניים | עוד {{count}} |
| Phone filter sheet button | הצגת פריט אחד | הצגת שני פריטים | הצגת {{count}} פריטים |
| Collapsed group size | פרק אחד | שני פרקים | {{count}} פרקים |

English needs only one and other (e.g. "1 more", "2 more").

### Hebrew strings

The builder copies these into `src/i18n/extra/he.json`, with the English meaning as the `en` value. The keys use the `web_calendar_` prefix, as the project's rules ask. The table is generated from `gen/calendar-he.json`, which the boards are drawn from, so the two always match.

| Key | Meaning (English) | Hebrew |
|---|---|---|
| `web_calendar_title` | Calendar (page and menu item) | לוח שנה |
| `web_calendar_today` | Today (button) | היום |
| `web_calendar_today_label` | "Today" beside the marker | היום |
| `web_calendar_previous` | Previous (button label for screen readers) | הקודם |
| `web_calendar_next` | Next (button label for screen readers) | הבא |
| `web_calendar_view_day` | Day view | יום |
| `web_calendar_view_week` | Week view | שבוע |
| `web_calendar_view_month` | Month view | חודש |
| `web_calendar_view_agenda` | Agenda view | סדר יום |
| `web_calendar_filters` | Filters | סינון |
| `web_calendar_filters_on` | Filters button label with count: "Filters, {{count}} on" | סינון, {{count}} פעילים |
| `web_calendar_clear_all` | Clear all | ניקוי הכול |
| `web_calendar_match` | Match | התאמה |
| `web_calendar_match_or` | OR · any | או · אחד מהם |
| `web_calendar_match_and` | AND · all | וגם · כולם |
| `web_calendar_match_not` | NOT · hide these | לא · הסתרת אלה |
| `web_calendar_match_sentence` | Sentence for OR with two types | מוצגים פריטים שהם {{a}} או {{b}}. |
| `web_calendar_release_type` | Release type | סוג יציאה |
| `web_calendar_type_episode` | Episode | פרק |
| `web_calendar_type_cinema` | Cinema release | יציאה לקולנוע |
| `web_calendar_type_digital` | Digital release | יציאה דיגיטלית |
| `web_calendar_type_physical` | Physical release | יציאה פיזית |
| `web_calendar_status` | Status | מצב |
| `web_calendar_in_library` | In your library | בספרייה שלך |
| `web_calendar_my_requests` | My requests | הבקשות שלי |
| `web_calendar_my_requests_unlinked` | Bubble: account not linked to Seerr | החשבון שלך עדיין לא מקושר ל-Seerr, ולכן אי אפשר להציג כאן את הבקשות שלך. |
| `web_calendar_collapse` | Collapse episodes | קיבוץ פרקים |
| `web_calendar_collapse_hint` | hint: "S01E01–E04 as one" | {{range}} כפריט אחד |
| `web_calendar_show_unmonitored` | Show unmonitored | הצגת פריטים שלא במעקב |
| `web_calendar_unmonitored_hint` | hint: faded | בגוון חלש |
| `web_calendar_count_of` | "21 of 34 releases this month" | {{shown}} מתוך {{total}} פריטים החודש |
| `web_calendar_apply_now` | "changes apply at once" | השינויים חלים מיד |
| `web_calendar_show_n_one` | Phone sheet button, count = 1 | הצגת פריט אחד |
| `web_calendar_show_n_two` | Phone sheet button, count = 2 | הצגת שני פריטים |
| `web_calendar_show_n_other` | Phone sheet button, other counts | הצגת {{count}} פריטים |
| `web_calendar_more_one` | "N more", count = 1 | עוד אחד |
| `web_calendar_more_two` | "N more", count = 2 | עוד שניים |
| `web_calendar_more_other` | "N more", other counts | עוד {{count}} |
| `web_calendar_open_day` | Open in Day view | פתיחה בתצוגת יום |
| `web_calendar_all_day` | All day | כל היום |
| `web_calendar_tba` | Episode name not announced | טרם פורסם |
| `web_calendar_late` | Late | באיחור |
| `web_calendar_requested` | Requested | התבקש |
| `web_calendar_now` | Now (line in Day view) | עכשיו |
| `web_calendar_episodes_one` | Group size, 1 | פרק אחד |
| `web_calendar_episodes_two` | Group size, 2 | שני פרקים |
| `web_calendar_episodes_other` | Group size, other | {{count}} פרקים |
| `web_calendar_film_year` | "2026 · Film" | {{year}} · סרט |
| `web_calendar_play` | Play | ניגון |
| `web_calendar_go_show` | Go to show | מעבר לסדרה |
| `web_calendar_go_film` | Go to film | מעבר לסרט |
| `web_calendar_go_episode` | Go to episode | מעבר לפרק |
| `web_calendar_details` | Details | פרטים |
| `web_calendar_request` | Request | בקשה |
| `web_calendar_request_in_library` | Request (already in your library) | בקשה (כבר בספרייה שלך) |
| `web_calendar_close` | Close | סגירה |
| `web_calendar_your_time_aired` | "Your time · aired 4 hours ago" | לפי השעה שלך · שודר לפני {{n}} שעות |
| `web_calendar_film_date_only` | Films have a date, no time | לסרטים יש תאריך בלבד, בלי שעה |
| `web_calendar_requested_toast` | Notice after Request | נשלחה בקשה ל-"{{title}}". |
| `web_calendar_undo` | Undo | ביטול |
| `web_calendar_empty_title` | Empty month title | אין שום דבר מתוכנן ב{{month}} |
| `web_calendar_empty_body` | Empty month text | אין פרקים או סרטים צפויים החודש. |
| `web_calendar_next_month` | Next month | החודש הבא |
| `web_calendar_back_today` | Back to today | חזרה להיום |
| `web_calendar_nomatch_title` | Filters hide everything | אין פריטים שמתאימים לסינון |
| `web_calendar_nomatch_body` | …which combination | אין החודש פריט שהוא גם {{a}} וגם {{b}}. |
| `web_calendar_clear_filters` | Clear filters | ניקוי הסינון |
| `web_calendar_edit_filters` | Edit filters | עריכת הסינון |
| `web_calendar_error_title` | Error title | לא הצלחנו לטעון את לוח השנה |
| `web_calendar_error_body` | Error text | השרת לא ענה. כדאי לבדוק את החיבור ולנסות שוב. |
| `web_calendar_try_again` | Try again | ניסיון חוזר |
| `web_calendar_partial` | One source failed (notice) | חלק מהפריטים לא נטענו. |
| `web_calendar_dismiss` | Dismiss | הסתרה |
| `web_calendar_missing_title` | Add-on missing | לוח השנה לא זמין בשרת הזה |
| `web_calendar_missing_body` | Add-on missing text | צריך תוסף בשרת. אפשר לבקש אותו ממי שמנהל את השרת. |
| `web_calendar_go_home` | Go to Home | מעבר לדף הבית |
| `web_calendar_unset_title` | Nothing connected | לוח השנה עדיין לא מוגדר |
| `web_calendar_unset_body` | Nothing connected text | אין מה להציג עד שמנהל השרת יחבר אותו. |
| `web_calendar_unset_admin` | Nothing connected, administrator | כדי למלא את לוח השנה, צריך לחבר שירות של סדרות או סרטים בהגדרות התוסף. |
| `web_calendar_open_addon` | Open add-on settings | פתיחת הגדרות התוסף |
