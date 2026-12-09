<!-- The admin data layer: what each file does and the confirmed SDK deep import paths (probe T2, SDK 1.0.2 generated for server 12.3, tested on 10.11.11). -->

# `features/admin/api`

| File | Purpose |
|---|---|
| `keys.ts` | `adminKey(area, ...)` = `qk('admin', area, ...)`; `adminKeys.*` for the live ones |
| `raw.ts` | the only place for raw calls: plugin configuration POST, splash and user image upload (base64) |
| `ticks.ts` | the only place that converts ticks (100 ns) to and from ms, seconds, minutes, hours, "HH:MM" |
| `configQueue.ts`, `resources.ts` | serialized whole-object writes: `updateConfig(resource, changes)` GETs fresh, applies only the changed paths, POSTs; resources for server config, named config, user policy |
| `useDraft.ts` | edits on top of a server value: changed paths, dirty count, summary, router blocker |
| `useAdminMutation.ts` | toast on error, narrow invalidation, no retry |
| `adminSocket.ts`, `liveReducer.ts`, `liveStore.ts` | the admin panel's share of the app's one live Jellyfin connection (`src/api/live/`: one WebSocket per browser, never the SDK's `api.subscribe`, see the top of `src/api/live/socket.ts`): the admin Start types held while an admin page is open, the pure reducer, the up/down flag and polling fallback. `liveSocket.test.ts` still tests the shared socket |
| `keys.ts` `liveTargets`, `refreshOnReturn.ts` | what other pages a socket message refreshes (activity log entry: everything about people; a session list with a new device: devices; LibraryChanged and a finished task: libraries; timers: Live TV), folded per key over 400 ms; and the refresh of every admin page on screen when the admin comes back to the tab, for what Jellyfin sends no message about (policies, renames) |
| `queries.ts`, `serverActions.ts`, `nowPlaying.ts`, `useAttention.ts` | Overview reads and actions |
| `playStats.ts`, `statsQueries.ts` | the Overview's chart data: Playback Reporting through two fixed read-only SELECTs (its SQL endpoint runs anything; `isReadOnlySelect` guards every call), else the activity log; libraries, people, item-to-library lookups |

Mount `useAdminLive()` and `useAdminRefreshOnReturn()` once in `AdminLayout`. Queries poll only while the socket is down (`useLivePoll`).

## Confirmed deep imports

No `exports` map: import `@jellyfin/sdk/lib/utils/api/<file>`; Vite resolves the extension.

| Area | File | Getter | Notes |
|---|---|---|---|
| System, Configuration, ActivityLog | `system-api` | `getSystemApi` | config, named config, restart, shutdown, logs, `getLogEntries`, `getSystemStorage` |
| Branding | `branding-api` | `getBrandingApi` | named branding config is `SystemApi.getNamedConfiguration` |
| Users | `user-api` | `getUserApi` | `updateUserPolicy` |
| Devices | `device-api` | `getDeviceApi` | |
| API keys | `authentication-api` | `getAuthenticationApi` | `getKeys`, `createKey`, `revokeKey` |
| Tasks | `scheduled-task-api` | `getScheduledTaskApi` | `getTasks`, `startTask`, `stopTask`, `updateTask` |
| Plugins, packages | `plugin-api` | `getPluginApi` | `updatePluginConfiguration` has no body: use `raw.ts` |
| Library structure | `library-structure-api` | `getLibraryStructureApi` | |
| Library | `library-api` | `getLibraryApi` | |
| Environment | `environment-api` | `getEnvironmentApi` | `getDirectoryContents`; no NetworkShares |
| Sessions | `session-api` | `getSessionApi` | |
| Backup | `backup-api` | `getBackupApi` | |
| Live TV | `live-tv-api` | `getLiveTvApi` | |
| Trickplay | `trick-play-api` | `getTrickPlayApi` | |
| Media segments | `media-segment-api` | `getMediaSegmentApi` | |
| Localization | `localization-api` | `getLocalizationApi` | |
| Display preferences | `display-preference-api` | `getDisplayPreferenceApi` | |
| Images (splash, user image) | `image-api` | `getImageApi` | uploads need `raw.ts` (the server wants base64 text) |

Sources: `docs/spec/admin/probe-results.md`, sections 3 and 4.
