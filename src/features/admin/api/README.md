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
| `adminSocket.ts`, `liveSocket.ts`, `liveReducer.ts`, `liveStore.ts` | live updates over one WebSocket per browser (a Web Lock picks the tab that holds it; the others hear it over a BroadcastChannel; never the SDK's `api.subscribe`, see the top of `liveSocket.ts`), the pure reducer, the up/down flag and polling fallback |
| `queries.ts`, `serverActions.ts`, `nowPlaying.ts`, `useAttention.ts` | Overview reads and actions |
| `playStats.ts`, `statsQueries.ts` | the Overview's chart data: Playback Reporting through two fixed read-only SELECTs (its SQL endpoint runs anything; `isReadOnlySelect` guards every call), else the activity log; libraries, people, item-to-library lookups |

Mount `useAdminLive()` once in `AdminLayout`. Queries poll only while the socket is down (`useLivePoll`).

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
