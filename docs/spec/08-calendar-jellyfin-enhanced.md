# 08 - Release Calendar from the Jellyfin Enhanced plugin

Research note. Source read on GitHub, repository `n00bcodr/Jellyfin-Enhanced`, branch `main`, in December 2026. Files read:

- `Jellyfin.Plugin.JellyfinEnhanced/Controllers/JellyfinEnhancedController.cs` (the server side)
- `Jellyfin.Plugin.JellyfinEnhanced/js/arr/calendar/*.js` (the browser side)
- `Jellyfin.Plugin.JellyfinEnhanced/Model/Arr/ArrItem.cs`
- `Jellyfin.Plugin.JellyfinEnhanced/Configuration/PluginConfiguration.cs`

The plugin version checked for this note answers `12.18.0.0` at `GET /JellyfinEnhanced/version`.

Goal: Wholphin Web gets its own Calendar page. It calls the plugin's API and has its own UI. No plugin code is copied (see Licence).

## Summary

- A normal Jellyfin user can use the calendar API. The endpoints need only a valid Jellyfin token (`[Authorize]`), not admin.
- The plugin's own controller on the Jellyfin server does all the work. It calls Sonarr and Radarr from the server. The browser never talks to Sonarr or Radarr.
- Sonarr and Radarr URLs and keys stay on the server. The browser never receives the keys.
- The endpoints do not check the plugin's "Calendar page enabled" switch. They answer whenever the plugin is installed and at least one Sonarr or Radarr instance is configured.
- Blockers: (1) the plugin must be installed on the user's server, so the feature must be hidden when it is missing; (2) the licence forbids copying code (GPL-3.0 against our GPL-2.0-only); (3) "Requests" needs the Jellyfin user to be linked to a Seerr user.

## 1. Calendar data

### Endpoints

All paths are under `/JellyfinEnhanced/`, on the Jellyfin server's own origin. Auth: the normal Jellyfin header `Authorization: MediaBrowser Token="..."` (or `X-Emby-Token`).

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/JellyfinEnhanced/arr/calendar?start=<ISO>&end=<ISO>` | any signed-in user | The events from all Sonarr and Radarr instances (and Shoko), already merged, de-duplicated and filtered to what the user may see. |
| POST | `/JellyfinEnhanced/arr/calendar/user-data` | any signed-in user | Favorite and watched flags for a list of events. Optional; only used for the "highlight" settings. |
| GET | `/JellyfinEnhanced/items/by-providers?providers[Tvdb]=..&types=Series` | any signed-in user | Maps provider ids to a Jellyfin item id. Fallback for the play button. |
| GET | `/JellyfinEnhanced/arr/requests?take=200&skip=0&userOnly=true&fields=keys` | any signed-in user | The user's Seerr requests, used for the "Requests" filter. |
| GET | `/JellyfinEnhanced/public-config` | anonymous allowed | Plugin settings the page needs (see section 4). |
| GET | `/JellyfinEnhanced/version` | anonymous | Plugin version. Use it to detect that the plugin is installed. |

### GET /arr/calendar

Query parameters:

| Name | Meaning |
|---|---|
| `start` | ISO 8601 instant. Default: today 00:00 UTC. The client sends the local midnight of the first day shown, as UTC (`toISOString()`). |
| `end` | ISO 8601 instant. Default: start + 90 days. The client sends the last millisecond of the last day shown. |

Rules on the server:

- If `end` is before `start`, they are swapped.
- The range is capped at 365 days.
- There are no type filters in the query. Filtering (cinema, digital, physical, episode, available, requests, unmonitored) is done in the browser.
- The server always asks Sonarr and Radarr for unmonitored items too (`unmonitored=true`). The `monitored` flag on each event lets the client hide them.
- Ranges the client uses: Day = that day; Week = 7 days from the configured first weekday; Month = first to last day of the month; Agenda = 30 days from the anchor date.

Response (200):

```json
{
  "events": [
    {
      "id": "15863",
      "source": "Sonarr",
      "type": "Series",
      "title": "<series title>",
      "subtitle": "S01E06 - <episode name>",
      "releaseDate": "2026-11-23T14:00:00.0000000Z",
      "releaseType": "Episode",
      "hasFile": false,
      "monitored": true,
      "posterUrl": "https://<tvdb-cdn>/<path>.jpg",
      "backdropUrl": "https://<tvdb-cdn>/<path>.jpg",
      "imdbId": "tt0000000",
      "itemId": "<jellyfin id, no dashes>",
      "itemEpisodeId": "<jellyfin id, no dashes>",
      "overview": "<text>",
      "tvdbId": 0,
      "seasonNumber": 1,
      "episodeNumber": 6,
      "episodeTvdbId": 0,
      "episodeImdbId": "tt0000000",
      "episodeTitle": "<episode name>",
      "finaleType": "season",
      "seriesId": 0,
      "tmdbId": 0,
      "instanceName": "<instance>",
      "alsoInInstances": ["<other instance>"]
    },
    {
      "id": "124-DigitalRelease",
      "source": "Radarr",
      "type": "Movie",
      "title": "<movie title>",
      "subtitle": "2012",
      "releaseDate": "2026-11-27T00:00:00.0000000Z",
      "releaseType": "DigitalRelease",
      "hasFile": true,
      "monitored": true,
      "posterUrl": "https://<tmdb-cdn>/<path>.jpg",
      "backdropUrl": "https://<tmdb-cdn>/<path>.jpg",
      "imdbId": "tt0000000",
      "itemId": "<jellyfin id, no dashes>",
      "tmdbId": 0,
      "instanceName": "<instance>"
    }
  ],
  "errors": [
    { "instanceName": "<name>", "source": "Sonarr", "reason": "<text>" }
  ]
}
```

Field notes (from `ArrItem.cs`; all optional fields are omitted or null when unknown):

| Field | Notes |
|---|---|
| `id` | Sonarr: the episode id. Radarr: `<movieId>-<releaseType>`. Unique inside one response. |
| `source` | `Sonarr`, `Radarr`, or `Shoko` (anime, only when Shoko is configured). |
| `type` | `Series` (an episode) or `Movie`. |
| `releaseType` | `Episode`, `CinemaRelease`, `DigitalRelease`, `PhysicalRelease`. Shoko events use `Anime`. |
| `subtitle` | Sonarr: `SxxEyy - episode name` (zero padded). Radarr: the year. |
| `releaseDate` | ISO UTC. Sonarr: air time (`airDateUtc`, or `airDate` as a fallback). Radarr: a calendar day stamped at 00:00 UTC (no time of day). |
| `hasFile` | True when Sonarr or Radarr has the file. This is the source of "Available". |
| `monitored` | Sonarr or Radarr "monitored" flag. |
| `posterUrl`, `backdropUrl` | Absolute URLs on an outside image CDN (TheTVDB, TMDb), taken from Sonarr's `remoteUrl` first. They are not Sonarr addresses. Either can be null. |
| `itemId` | Jellyfin id (32 hex, no dashes) of the series or movie, when the server could match it by provider ids (Tvdb, Tmdb, Imdb). Already filtered to what the user can open. |
| `itemEpisodeId` | Jellyfin id of the exact episode, when matched by the episode's Tvdb or Imdb id. Often missing. |
| `finaleType` | `season` or `series` when the episode is a finale. |
| `alsoInInstances` | Names of other Sonarr/Radarr instances that hold the same event (merged). |
| `overview` | Sonarr only. May be removed by the plugin's Spoiler Guard for that user. |

Server work behind it, in order: fetch every enabled Sonarr and Radarr instance in parallel (15 s timeout each), map to the shape above, resolve Jellyfin ids with one batch provider lookup, drop events in libraries the user cannot access (when the admin setting `CalendarFilterByLibraryAccess` is on, the default), merge duplicates across instances, apply the Spoiler Guard, return. A failing instance does not fail the call: it adds an entry to `errors` and the rest still arrives.

Sonarr call used: `GET /api/v3/calendar?includeSeries=true&unmonitored=true&start=..&end=..`. Radarr call used: `GET /api/v3/calendar?unmonitored=true&start=..&end=..`. Radarr movies give up to three events each (cinema, digital, physical), one per release date in the range.

### POST /arr/calendar/user-data (optional)

Request body:

```json
{ "events": [ { "id": "15863", "type": "Series", "itemId": "<id>", "itemEpisodeId": "<id>" } ] }
```

Only `id`, `type`, `itemId` and `itemEpisodeId` matter. Response:

```json
{ "results": [ { "id": "15863", "isFavorite": false, "isWatched": true } ] }
```

Wholphin Web can skip this endpoint: it can read the same data from normal Jellyfin item queries (`UserData.Played`, `IsFavorite`) using `itemId` / `itemEpisodeId`. Note the plugin treats "favorite" as the old `Likes` flag, not Jellyfin's favorite flag.

### GET /items/by-providers

`GET /JellyfinEnhanced/items/by-providers?providers[Tvdb]=<id>&providers[Imdb]=<id>&types=Series` returns a bare JSON string with the Jellyfin id (no dashes), or `400` with the text `"No provider ids supplied or no items found"` when nothing visible matches. Keys: `Imdb`, `Tvdb`, `Tmdb`, `Shoko Episode`, `Shoko Series`. `types` is a comma list of item kinds (`Movie`, `Series`, `Episode`).

### Who serves it

The plugin's own ASP.NET controller inside Jellyfin. The browser calls only Jellyfin. The controller calls Sonarr and Radarr server-side with the admin's API keys. There is no browser-to-Sonarr or browser-to-Radarr call anywhere in the calendar code.

## 2. Access

### Authentication

- `/arr/calendar`, `/arr/calendar/user-data`, `/items/by-providers`, `/arr/requests`: `[Authorize]` only. Any signed-in Jellyfin user passes. No admin check. Without a token the answer is `401`.
- `items/by-providers` additionally limits non-admins to titles they may see.
- Approve, decline and request options (`/arr/requests/{id}/...`) need Seerr manager rights. Not needed for the calendar.

### Settings that must be on

Server side: none gate the calendar endpoints. In particular `CalendarPageEnabled` is only read by the plugin's own browser script (the plugin's page and menu entry); the controller does not look at it. Needed in practice:

- The plugin is installed and enabled.
- At least one Sonarr or Radarr instance is configured and enabled in the plugin settings. If none is, the answer is `200` with an empty `events` list and (when instances exist but are disabled) an entry in `errors`.

Because the flag is not enforced, Wholphin Web should read `CalendarPageEnabled` from `public-config` and treat it as the admin's wish: show the Calendar entry only when it is true.

### Where Sonarr and Radarr URLs and keys live

- In the plugin's server configuration: `SonarrInstances` / `RadarrInstances` (JSON lists of name, URL, API key, URL mappings, enabled), plus the older `SonarrUrl`/`SonarrApiKey` fields.
- The browser never gets the keys. Confirmed in the code: `GET /private-config` (the only place that lists Sonarr and Radarr instance URLs) returns an empty object for non-admins. `public-config` contains the calendar settings only (section 4), no Sonarr or Radarr URL or key.
- Calendar events never carry an arr URL. Image URLs are the outside CDN addresses (see the field notes).

## 3. Logic in the client

All of this is in `calendar-page-data.js` and `calendar-page-render-events.js`. Wholphin Web should follow the behavior, not the code.

### Available

"Available" means `event.hasFile === true`, that is: Sonarr or Radarr says it has the file. It does not query the Jellyfin library. Filter chip "Available" keeps events with `hasFile`. The time pill is green when `hasFile`; otherwise it is grey, or marked late (24 h or more after release) or past.

A small difference for a better port: `itemId` being present means the title exists in Jellyfin, but the episode file may not be there yet. Using `hasFile` as the plugin does is the safe rule.

### Requests (Jellyseerr / Seerr)

- The "Requests" chip only shows when public-config says `JellyseerrEnabled` is true and the admin has not set `CalendarForceOnlyRequested`.
- The client pages through `GET /arr/requests?take=200&skip=N&userOnly=true&fields=keys` until `totalPages` is done and keeps a set of `"tv:<tmdbId>"` / `"movie:<tmdbId>"` strings from each request's `type` and `tmdbId`.
- An event matches when `"<tv|movie>:<event.tmdbId>"` is in the set. `Series` events use `tv`, others `movie`.
- Admin settings `CalendarShowOnlyRequested` (chip starts on) and `CalendarForceOnlyRequested` (always only requested items, chip hidden) change the defaults.
- Live check: for the test account `/arr/requests` answers `404` with `"Current Jellyfin user is not linked to a Seerr user."`. So the Requests filter only works for users the plugin has linked to Seerr.
- Wholphin Web already has its own Seerr client (`src/api/seerr/`, `src/features/discover/`). Its request list could drive the same filter without the plugin endpoint, matching on `tmdbId` and media type.

### Unmonitored

A client-side toggle named "Unmonitored", off by default, stored in localStorage per user. When off, events with `monitored === false` are dropped. In the filter chip row it is a toggle on its own, not part of the AND/OR/NOT logic.

### Filters, AND / OR / NOT, collapse

- Chips: Cinema Release, Digital Release, Physical Release, Episode, (Anime when Shoko is set up), Available, Requests, plus Watchlist and Watched when the "highlight" admin settings are on.
- With no chip on, everything shows. With chips on, the default is OR ("any"). The AND button ("all", needs two chips) requires every chip to match. NOT inverts the final result. Chip set, mode and NOT are stored per user in localStorage.
- Match tests: `Available` = `hasFile`; `Requests` = see above; `Watchlist` = favorite, `Watched` = watched (from the user-data call); every other chip = `event.releaseType === chip`.
- "Collapse episodes" (default on, stored per user): several `Series` events of one title and season on the same local day merge into one entry labelled `SxxEyy-Eyy` (first to last episode), with an expand button. A collapsed group has no play button. A finale adds a bullet and the word "Finale" to the subtitle.

### Time zones

- Sonarr events are real instants. The client does `new Date(releaseDate)`, groups by the local calendar day, and shows `toLocaleTimeString` in the viewer's zone. The time is hidden when it is exactly 00:00 local.
- Radarr events are calendar days stamped 00:00 UTC. Read as instants they would fall on the previous day west of UTC. The client therefore takes the first 10 characters (`YYYY-MM-DD`) and rebuilds the date as local midnight, and drops any that fall outside the range shown. Radarr entries show no time.
- The server widens Radarr's start to the whole first UTC day for the same reason, and the client trims it back.
- Shoko (anime) events also have a day only; the client sorts them after timed events of that day.
- Time format setting: `5pm/5:30pm` means 12-hour, anything else means 24-hour.

### Play button target

Shown when `hasFile` is true and the entry is not a collapsed group. On click, in order:

1. Movie: go to `itemId`. Series episode: go to `itemEpisodeId`.
2. If that id is missing: ask `GET /items/by-providers` with the episode ids (`Imdb`, `Tvdb` from `episodeImdbId`, `episodeTvdbId`) and `types=Episode`; if that finds nothing, ask with the series ids (`Imdb`, `Tvdb`, `Tmdb`) and `types=Series` (or `Movie` for movies).
3. If an id is found, navigate to `#/details?id=<id>`, which is Jellyfin web's detail page (not playback). In Wholphin Web use `nav.item(id)` for the detail page, or `nav.play(id)` if a direct play is wanted.
4. Clicking the card body itself (not the play button) does the same, with the series preferred (`preferSeries`).

The server has already tried to match `itemId` / `itemEpisodeId` by provider ids using the Jellyfin database, so the by-providers fallback is rarely needed. Live check: most events had `itemId` and almost none had `itemEpisodeId`; so for most episodes with a file the play press finds only the series id and falls through to the provider lookup for the episode.

## 4. Settings

### Admin settings (plugin config, read by every client from `GET /public-config`)

| Key | Default | Meaning |
|---|---|---|
| `CalendarPageEnabled` | false | Show the calendar entry in the plugin's UI. Not enforced by the endpoints. |
| `CalendarUseCustomTabs`, `CalendarUsePluginPages`, `CalendarUseNativeTab` | false | Where the plugin mounts the page in Jellyfin web. Not relevant for Wholphin Web. |
| `CalendarFirstDayOfWeek` | `Monday` | First column of Week and Month views. English day name. |
| `CalendarTimeFormat` | `5pm/5:30pm` | 12-hour clock; any other value means 24-hour. |
| `CalendarHighlightFavorites` | false | Enables the Watchlist chip and favorite highlight. |
| `CalendarHighlightWatchedSeries` | false | Enables the Watched chip and highlight. |
| `CalendarFilterByLibraryAccess` | true | Server hides events from libraries the user cannot open. |
| `CalendarShowOnlyRequested` | false | The Requests chip starts on. |
| `CalendarForceOnlyRequested` | false | Always only the user's requests. |
| `JellyseerrEnabled` | | Seerr is configured; allows the Requests chip. |
| `ShokoConfigured` | | Adds the Anime chip and Shoko events. |

### Per-user settings (the plugin's `settings.json`, GET/POST `/JellyfinEnhanced/user-settings/{userId}/settings.json`, own user only)

| Key | Values | Default |
|---|---|---|
| `calendarDefaultViewMode` | `agenda`, `day`, `week`, `month` | `agenda`. Changing view in the page saves it. |
| `calendarDisplayMode` | `list`, `backdrop`, `cards` | `list`. (Grid-like layouts are the month grid with list, backdrop or card entries; the agenda view ignores the mode.) |

### Per-user, kept in the browser (localStorage in the plugin)

`showUnmonitored` (default off), `collapseEpisodes` (default on), the filter chips with match mode and NOT. Wholphin Web would keep these in its own per-user preferences store instead of the plugin's `settings.json`; writing the plugin's file is not needed.

The views asked for are Day, Week, Month and Agenda. The layouts asked for (list, poster and grid) map to the plugin's display modes: list, backdrop (image behind the entry) and cards (poster cards).

## 5. Live check (read-only)

Done with the test account only. Only GET requests, plus the standard sign-in POST. No data was changed. No titles are recorded here.

A Jellyfin server with the plugin installed:

| Request | Result |
|---|---|
| `GET /JellyfinEnhanced/version` (no token) | 200, plugin installed, version 12.18.0.0 |
| `GET /JellyfinEnhanced/public-config` | 200. Carries `CalendarPageEnabled`, `JellyseerrEnabled`, the first day of the week, the clock format, the library-access filter and whether Shoko is configured. |
| Test account is an administrator? | No (`GET /Plugins` returned 403). So the results below are what a normal user gets. |
| `GET /JellyfinEnhanced/arr/calendar` without token | 401 |
| `GET /JellyfinEnhanced/arr/calendar?start=..&end=..` as the test user, 59 days | 200, `errors: []`, episodes and films (all three release types), some with `hasFile` true and some false, some with `monitored` false. Posters on the TVDB and TMDb CDNs. |
| Same with a range of 800 days | 200 (range is capped at 365 days server-side) |
| `GET /JellyfinEnhanced/arr/requests?userOnly=true&fields=keys` | 404 `"Current Jellyfin user is not linked to a Seerr user."` for the test account |
| `GET /JellyfinEnhanced/items/by-providers?providers[Tvdb]=..&types=Series` (id taken from a calendar event) | 200, bare JSON string, 32 hex characters |
| Same with an unknown id | 400 with a text message |
| `GET /JellyfinEnhanced/arr/queue` | 200, `{ items, errors }` |
| `GET /JellyfinEnhanced/arr/history?take=1` | 200, `{ items, totalPages, visible }` |

Observed key set of an event: `id, source, type, title, subtitle, releaseDate, releaseType, hasFile, monitored, posterUrl, backdropUrl, imdbId, itemId, itemEpisodeId, overview, tvdbId, seasonNumber, episodeNumber, episodeTvdbId, episodeTitle, finaleType, seriesId, tmdbId, instanceName`. Absent keys are omitted, not null. Sonarr `releaseDate` values carry a time of day (for example 14:00Z); Radarr values are always `T00:00:00Z`.

Not tried, because it is not a GET: `POST /arr/calendar/user-data`. The per-user `settings.json` and `bookmark.json` GET calls were also skipped, since the plugin seeds a default file on first read.

Test server `http://localhost:8097`: no connection (not running at the time of the check). The plugin therefore could not be checked there; it very probably does not have it.

## 6. Licence

- Jellyfin Enhanced is GPL-3.0 (GitHub shows GPL-3.0 and the README says "Licensed under GPL-3.0").
- Wholphin Web is GPL-2.0-only. GPL-2.0-only and GPL-3.0 are not compatible: code under GPL-3.0 cannot be merged into a GPL-2.0-only work, because the 2.0-only licence has no "or later" clause to allow it.
- Do not copy or translate plugin code (JS, CSS, strings, icons, locale files). Write our own UI from the behavior in this note.
- Calling the plugin's HTTP API from our own code is fine. An API is an interface; this note describes only facts (paths, field names) needed to talk to it. Do not paste large code blocks from the plugin into the repository.
- Use the plugin's field names and endpoint paths as they are, since they are needed for interoperability.

## 7. Requests, Bookmarks and Enhanced Panel

### Requests (the plugin's "Requests" / downloads page)

It is the plugin's Seerr request list with live download progress. Data comes from `GET /arr/requests?take&skip&filter&userOnly&fields` (requests from Seerr, enriched; managers see everyone's, others see their own), `GET /arr/queue` (the Sonarr and Radarr download queue, filtered to the user's own requests), `GET /arr/history?take&skip` (recent completed downloads, bounded to 200 items, admin-only if set), and manager actions `POST /arr/requests/{id}/approve`, `/decline`, `GET /arr/requests/{id}/options`, `DELETE /arr/requests/{id}`. The settings are `DownloadsPageEnabled`, polling interval, history visibility. Wholphin Web covers the request list and request/cancel flow through Seerr itself (`src/features/discover/SeerrRequestsTab.tsx`, `src/api/seerr/`, and the CODE-MAP rows for the Request tab). It does not show Sonarr/Radarr download queue or progress, nor approve/decline for managers through the plugin. The live queue and history are the only new parts and need the plugin. The test account is not linked to Seerr in the plugin, so a quick check of request rows was not possible.

### Bookmarks

Per-user timestamp bookmarks inside media ("jump to 12:40 in this episode") with labels, plus a library page that lists them. Storage is the plugin's own per-user file: `GET` / `POST /JellyfinEnhanced/user-settings/{userId}/bookmark.json` (a dictionary of bookmark objects: itemId, tmdbId, tvdbId, mediaType, name, timestamp in seconds, label, createdAt, updatedAt, syncedFrom, seasonNumber, episodeNumber), and `POST .../bookmark.json/add` for a single add. Auth: a signed-in user, own file only. Wholphin Web has nothing like it (a search of `src/` and `docs/CODE-MAP.md` finds no bookmark feature; the one `bookmark` hit in `SettingsPage.tsx` is a comment about old links). It would need a player button that saves `currentTime`, a page that lists them, and a seek on open. The data could use the plugin file or a store of our own; using the plugin file keeps bookmarks shared with Jellyfin web.

### Enhanced Panel (the plugin's settings and shortcuts panel)

A floating panel in Jellyfin web where a user sets the plugin's per-user options: keyboard shortcuts, auto-skip intro and outro, subtitle and audio defaults, pause-screen, media tags (quality, language, rating and genre badges on posters), "Elsewhere" streaming-availability and reviews, hidden content, and the calendar options. Data: `GET/POST /user-settings/{userId}/settings.json`, `shortcuts.json`, `elsewhere.json`, `ddd-triggers.json`, the media-tags export/preview/presets routes, and the admin-only `private-config`. All own-user only. Wholphin Web has its own settings in `src/features/settings` and the preferences store (`src/stores/preferences`), and its own keyboard handling. The plugin panel is a collection of Jellyfin web tweaks; most items either already exist in Wholphin Web (skip intro, subtitle defaults, shortcuts) or are decorations that would each be a separate decision (media tags, Elsewhere, reviews). Nothing in it is needed for the calendar.

## Design hints for the Wholphin Web port (not from upstream)

- One Query hook per range: key `qk('calendar', start, end)`, `staleTime` of a few minutes (Sonarr and Radarr are asked live and a slow instance takes up to 15 s).
- Detect the plugin once per session with `GET /JellyfinEnhanced/public-config` (or `/version`). A 404 means not installed: hide the Calendar entry.
- Show `errors` as a small banner, not an alert; the events still arrive.
- Poster images load from outside CDNs (TheTVDB, TMDb) straight from the viewer's browser. When `itemId` is set, the Jellyfin image for it (`src/api/images`) keeps images on the Jellyfin origin and avoids the outside request; use the CDN URL only as a fallback.
- Compute day buckets exactly as in section 3 (Radarr date-only, Sonarr instant) or movies will show a day early west of UTC.
- Open Questions for the owner: show the calendar for users who are not admins (yes, allowed); whether to show unmonitored items by default (plugin: no); how to treat collapsed groups when playing (plugin: no play button on a group).
