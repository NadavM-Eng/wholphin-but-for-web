# Admin statistics: what the data allows (research, 2026-12-08)

Research for a new admin page, **Statistics**. The owner's example: when someone requested a movie, how many other people watched it, not only the requester. This file covers which sources hold the data, what each statistic would cost, and the data shape for the designer. Nothing is built yet.

All names and titles below are invented.

## 1. Sources

### Seerr (through our same-origin proxy, `/seerr-proxy/api/v1`)

| Call | Gives | Needs |
|---|---|---|
| `GET /request?take=100&skip=n&filter=all&sort=added` | Every request (paged). Each has `id`, `status` (1 pending, 2 approved, 3 declined, 4 failed, 5 completed), `createdAt`, `updatedAt`, `type` (movie/tv), `is4k`, `seasons[]`, `isAutoRequest`, `requestedBy` and `modifiedBy` (users, below), and `media` (below). | `ADMIN` or `MANAGE_REQUESTS`; anyone else sees only their own requests |
| `GET /request/count` | Totals by status (`total`, `movie`, `tv`, `pending`, `approved`, `declined`, `processing`, `available`, `completed`). | as above |
| `GET /user?take=100&sort=requests` | Users with `requestCount`, `displayName`, `jellyfinUserId`, `jellyfinUsername`, `userType`, `createdAt`. | `MANAGE_USERS` or `ADMIN` |
| `GET /media?take=100&filter=available&sort=mediaAdded` | Media with `mediaAddedAt` (when the title reached the library), `status`, `jellyfinMediaId`. | `ADMIN`/`MANAGE_REQUESTS` |
| `GET /user/{id}/watch_data`, `GET /media/{id}/watch_data` | Play counts and viewers. **Tautulli (Plex) only**: on a Jellyfin setup it answers "Tautulli API not configured". Not usable. | `ADMIN` |

Two fields link Seerr to Jellyfin:
- `media.jellyfinMediaId` is the Jellyfin item id (a Movie, or the Series for TV). `jellyfinMediaId4k` is the 4K copy.
- `requestedBy.jellyfinUserId` is the Jellyfin user id.

Both are in the request list and are not hidden from admins. `media.mediaAddedAt` is null until Seerr's library sync has seen the title.

**Access.** The panel calls Seerr as the signed-in person. Two ways work:
- **Seerr session cookie:** the person signed in to Seerr in Discover. It is enough only if their Seerr account has `ADMIN` or `MANAGE_REQUESTS`.
- **Seerr API key:** entered once per tab, kept in `sessionStorage`, sent as `X-Api-Key` (already supported in `src/api/seerr/session.ts`).

If neither gives admin rights, the page shows only the Jellyfin parts and says why.

### Jellyfin (admin token the panel already has)

| Call | Gives | Cost |
|---|---|---|
| `GET /Users` | Every user (id, name). | 1 |
| `GET /Items?userId=U&recursive=true&includeItemTypes=Movie,Series&isPlayed=true&enableUserData=true&fields=` (paged) | Everything **U** has finished, with `UserData.PlayCount`, `LastPlayedDate`, `Played`. A Series counts as played only when every episode is. | 1–2 per user |
| `GET /Items?userId=U&ids=a,b,…&enableUserData=true` | U's state on given items (≤ 100 ids per call). For a Series: `UserData.PlayedPercentage` and `UnplayedItemCount`, so "started it" = percentage > 0. | users × ⌈items/100⌉ |
| `GET /Items?userId=U&parentId=SERIES&recursive=true&includeItemTypes=Episode&isPlayed=true&limit=0` | Episodes U finished in one series (`TotalRecordCount`). | 1 per user per series: too dear for lists, fine for one title's detail |

Caveats:
- `Played` can be set by hand ("mark played") without watching.
- `PlayCount` counts finished plays only.
- `LastPlayedDate` is the latest start, not the first watch. First watch needs Playback Reporting.

### Playback Reporting plugin (when installed; the panel already detects it)

Its table `PlaybackActivity` (`DateCreated`, `UserId`, `ItemId`, `ItemType`, `ItemName`, `PlayDuration`, `ClientName`, `PlaybackMethod`) is the only source of **every play with its date**. Two things follow:
- "First watched after it arrived" and "time watched" are exact.
- One fixed SELECT answers "who watched which item" for the whole server:

  `SELECT UserId, ItemId, COUNT(*), MIN(DateCreated), MAX(DateCreated), SUM(PlayDuration) FROM PlaybackActivity GROUP BY UserId, ItemId`

  That is 1 call, however many users there are.

Episodes are stored by episode id. To group them by series, read the episodes' `SeriesId` (`GET /Items?ids=…&fields=SeriesId`, ⌈episodes/100⌉ calls, cached), or match the `ItemName` prefix (`Series - s01e02 - …`), which is cheaper but approximate.

The plugin only knows plays from the day it was installed. Older plays fall back to Jellyfin `UserData`, with no dates.

All SQL stays as constant SELECTs checked by `isReadOnlySelect()` (`src/features/admin/api/playStats.ts`). The plugin's endpoint runs any statement it is given.

### Streamystats (separate app on this machine, port 3005; looked at only)

Streamystats v2.22.3 is a Next.js app with its own Postgres. It syncs sessions and items from Jellyfin, and shows watch history, most watched, per-user statistics and "viewers of an item". Its JSON routes are guarded:
- **Its own sign-in session:** for example `GET /api/servers/{id}/items/{itemId}/viewers` answers 403 without one.
- **A Jellyfin token in a `MediaBrowser` header:** checked against Jellyfin, on some routes only.

Its statistics pages are server-rendered, not an API, and it knows nothing about Seerr. Recommendation: **do not depend on it**. At most, put an "Open in Streamystats" link on a title when the owner has set its address.

## 2. Proposed statistics, ranked

Cost is the calls one page load makes, for a home server of about 10 people and 300 requests (≈ 3 Seerr pages). PR = Playback Reporting installed. The data is computed in the browser and cached 10 minutes (TanStack Query); nothing is stored on the server.

| # | Statistic | What it shows | Data | Calls per page | Permissions |
|---|---|---|---|---|---|
| 1 | **Requests and who watched them** (owner's example) | One row per request: title, poster, requester, requested on, arrived on, status; whether the requester watched it (and when); how many others watched it, with their avatars and names on hover; days from arrival to first watch. Summary tiles: % of requests watched by the requester, % watched by someone else, average number of other viewers. | Seerr requests + Jellyfin per-user played sets (or one PR query) | Seerr ⌈R/100⌉ + Jellyfin 1 + users × 1–2 (≈ 25); with PR: Seerr 3 + 1 SQL + 1 | Jellyfin admin; Seerr ADMIN or MANAGE_REQUESTS |
| 2 | **Requested but nobody watched** | Titles that arrived ≥ 30/60/90 days ago that nobody, not even the requester, has started. Sorted by age, with size on disk if wanted. Clean-up candidates, look-only here. | Same as 1 | Same as 1 (same cache) | Same |
| 3 | **Requested for someone else** | Requests the requester never watched but others did. | Same as 1 | Same | Same |
| 4 | **People and their requests** | Per person: requests made (approved/declined/pending/failed), share they watched ("follow-through"), share others watched, last request. Sortable table. | Seerr users + requests + item 1 data | + 1 Seerr call | Seerr MANAGE_USERS or ADMIN |
| 5 | **Most requested and most shared** | Titles requested by more than one person (duplicate requests and 4K + HD), and requests with the most other viewers. | Same as 1 | Same | Same |
| 6 | **Waiting requests** | Pending requests by age, approved-but-not-arrived ones by age (processing too long), failed ones. Seerr only. | Seerr requests (`status`, `media.status`) | Seerr ⌈R/100⌉ | Seerr MANAGE_REQUESTS |
| 7 | **Time to watch** | Median days from arrival to the requester's first watch, per person and overall. Exact only with PR; with `UserData` only "watched or not". | PR plays + Seerr `mediaAddedAt` | 1 SQL + Seerr pages | PR + Jellyfin admin |
| 8 | **Top watchers** | Per person: titles finished, hours watched (PR), favourite library. The Overview already has plays per person, so this is a ranked list behind a "See all", not a new chart. | PR plays, or `UserData` played sets | 1 SQL, or users × 1–2 | Jellyfin admin |
| 9 | **Library titles nobody watched** (not only requested ones) | Movies and series no one has started. | Every user's played set, against the library item list | users × 1–2 + 1–3 library pages; with PR 1 SQL + library pages | Jellyfin admin |

Recommended first build: **1 + 2 + 3 + 4 on one page**. They share one data load, and 6 is cheap to add. 7 and 9 come later, when PR is installed.

## 3. Data shape for the designer

Units: dates are UTC milliseconds; `null` means unknown.

```ts
interface StatsPerson {
  jellyfinUserId: string | null
  seerrUserId: number | null
  name: string
  avatarUrl: string | null
}

interface RequestRow {
  requestId: number
  title: string
  year: number | null
  kind: 'movie' | 'tv'
  posterUrl: string | null
  is4k: boolean
  requester: StatsPerson
  requestedAt: number
  /** Seerr request status: pending, approved, declined, failed, completed. */
  status: 'pending' | 'approved' | 'declined' | 'failed' | 'completed'
  /** When the title reached the library (Seerr mediaAddedAt); null if not yet. */
  arrivedAt: number | null
  jellyfinItemId: string | null
  /** The requester's own state: finished, started (TV partly), or not. */
  requesterWatched: 'finished' | 'started' | 'no'
  /** null without Playback Reporting. */
  requesterFirstWatchedAt: number | null
  /** Other people who started or finished it, most recent first. */
  otherViewers: { person: StatsPerson; state: 'finished' | 'started'; lastWatchedAt: number | null }[]
  /** Days from arrival to anyone's first watch; null when not watched or unknown. */
  daysToFirstWatch: number | null
}

interface PersonRequestStats {
  person: StatsPerson
  requests: number
  byStatus: Record<'pending' | 'approved' | 'declined' | 'failed' | 'completed', number>
  /** Share of their arrived requests they watched themselves (0–1). */
  watchedOwn: number
  /** Share of their arrived requests someone else watched (0–1). */
  watchedByOthers: number
  lastRequestAt: number | null
}

interface StatisticsPage {
  source: { seerr: 'admin' | 'ownOnly' | 'none'; playbackReporting: boolean }
  tiles: {
    requests: number
    arrived: number
    watchedByRequester: number
    watchedByOthers: number
    neverWatched: number
  }
  requests: RequestRow[]
  people: PersonRequestStats[]
  /** Arrived ≥ the chosen number of days ago and started by nobody. */
  neverWatched: RequestRow[]
}
```

Invented example, for the mockup only:

```json
{
  "source": { "seerr": "admin", "playbackReporting": true },
  "tiles": { "requests": 128, "arrived": 112, "watchedByRequester": 81, "watchedByOthers": 64, "neverWatched": 17 },
  "requests": [
    {
      "requestId": 901, "title": "The Lantern Keeper", "year": 2024, "kind": "movie", "posterUrl": null, "is4k": false,
      "requester": { "jellyfinUserId": "u-robin", "seerrUserId": 4, "name": "Robin", "avatarUrl": null },
      "requestedAt": 1761955200000, "status": "completed", "arrivedAt": 1762041600000, "jellyfinItemId": "i-lantern",
      "requesterWatched": "finished", "requesterFirstWatchedAt": 1762128000000,
      "otherViewers": [
        { "person": { "jellyfinUserId": "u-sam", "seerrUserId": 2, "name": "Sam", "avatarUrl": null }, "state": "finished", "lastWatchedAt": 1763251200000 },
        { "person": { "jellyfinUserId": "u-alex", "seerrUserId": null, "name": "Alex", "avatarUrl": null }, "state": "started", "lastWatchedAt": 1763683200000 }
      ],
      "daysToFirstWatch": 1
    }
  ]
}
```

## 4. Open questions for the owner

- **Who counts as "watched":** finished only, or also started? The proposal shows both, as finished and started.
- **4K and HD:** count a request's 4K copy as the same title, or separately?
- **Privacy:** the page shows each person's viewing to the administrator. That is already true of the activity log, but this page makes it easy to read. Show names, or only counts, by default?
