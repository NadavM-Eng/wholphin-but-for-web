<!-- Results of the admin-panel trial T2 (transport and API facts), probed on the throwaway test Jellyfin 10.11.11 with tools/admin-probe/probe.mjs. -->

# T2 probe results: transport and API facts

Server: the throwaway test Jellyfin, version 10.11.11, probed with the admin test account. Script: `node tools/admin-probe/probe.mjs` (refuses any port except the throwaway's; prints no credentials, tokens or addresses). Every write was reverted in the same run; the only leftovers are activity log rows, which the API cannot delete (see "Writes made"). "Confirmed / refuted / not probed" is stated per question.

## Summary

| # | Question | Result |
|---|---|---|
| 1 | CORS preflights for POST, DELETE, PUT with `Authorization` | **Confirmed**, from the dev origin and from a different origin. |
| 2 | WebSocket with `ApiKey=` and `api_key=` | **Confirmed**: both open, with a session token and with a server API key. `ApiKey=` works on 10.11, so the build uses it. A wrong token is refused. Push messages arrive only when the data changes (see 2). |
| 3 | SDK deep paths | **Confirmed** for every class the plan lists except two with no class of their own (Configuration, ActivityLog, Package are methods of `SystemApi`/`PluginApi`; ClientLog is `SystemApi.logFile`). The inventory's SDK column matched the installed SDK on all 197 rows compared. Three methods have no usable body parameter (see 3). |
| 4 | Body shapes | Plugin configuration: JSON object, SDK cannot send it. Splash and user image: base64 text with an image content type, SDK cannot send it. Directory browsing: see 4. |
| 5 | Facts | All settled except backup duration and size: **not probed**. |
| 6 | Overview shapes | Listed in section 6. |
| 7 | Jellyfin 12 | Documents only, section 7. |

## 1. CORS: confirmed

OPTIONS preflights with `Access-Control-Request-Headers: authorization,content-type`, once with `Origin` set to the app's dev origin and once with `Origin` set to an unrelated HTTPS origin, for `POST /Branding/Splashscreen`, `DELETE /Devices`, `PUT /Items/{id}` and `POST /System/Configuration`:

- every preflight answers **204**;
- `Access-Control-Allow-Origin: *` for both origins (no echo, no credentials flag);
- `Access-Control-Allow-Methods` contains only the requested method;
- `Access-Control-Allow-Headers` contains exactly `authorization,content-type`;
- no `Access-Control-Max-Age` (browsers fall back to their short default, so each write costs a preflight; harmless).
- A real `GET /System/Info` with `Origin` and `Authorization` answers 200 with `Access-Control-Allow-Origin: *`. There is **no** `Access-Control-Expose-Headers`, so a browser page cannot read custom response headers such as `Content-Range` (not needed, see 5, Range). `Content-Length` and `Content-Type` are readable as usual.

Because the allowed origin is `*`, the `Authorization` header (not cookies) must carry the token. That is what the app does. The stop condition in the plan ("CORS fails for writes") did not occur.

Limit of the evidence: Node `fetch` with an explicit `Origin` header, not a browser. The server's CORS middleware is global (the answers were identical for four unrelated routes), so this is enough.

## 2. WebSocket `/socket`

**Both `ApiKey=<token>` and legacy `api_key=<token>` connect** (`/socket?ApiKey=...&deviceId=...`), with the admin session token and with a server API key. A wrong token never opens (close code 1006). The build uses `ApiKey=`.

Messages, with the client sending `{"MessageType":"SessionsStart","Data":"0,1000"}` (data is `"<initial delay ms>,<interval ms>"`), `ScheduledTasksInfoStart` and `ActivityLogEntryStart` the same way:

| Message | When |
|---|---|
| `ForceKeepAlive` (`Data` number, 60) | at once on connect (about 10 ms). Answer with `{"MessageType":"KeepAlive"}`; the server answers with a `KeepAlive` that has no `Data`. |
| `Sessions` (`Data`: array of session objects) | **only when the session list changes**, not on a timer. A sign-in by another user gave it about 2 s after subscribing (interval 1000 ms). |
| `ActivityLogEntry` | on new activity. In this run three messages arrived, each with `Data` an **empty array** `[]`, although new rows existed. Treat it as a "something changed, refetch page 1" signal; do not read entries from it. |
| `ScheduledTasksInfo` (`Data`: array of task objects) | **not observed**: nothing changed during the run and no task was started (starting one is outside this trial). It is expected while a task runs or changes state. |

Important consequences for F3:

- There is **no initial push** after `...Start`. The first state must come from the normal HTTP queries; the socket only reports changes. The "`Sessions` every 1.5 s" interval does not mean a message per tick.
- With the socket idle for the whole run, no message other than keep-alive came. The 2 s polling fallback while the socket is down is still right, but while the socket is up, Overview should not expect a heartbeat from `Sessions`, so a stuck "Now playing" position needs the polling anyway if the play position must tick (the position is part of `PlayState`, so it only changes when a client reports progress).
- Closing the socket cleanly with code 1000 needs nothing special. The sessions that the probe's sign-ins created were removed by deleting their device records.

## 3. SDK `@jellyfin/sdk` 1.0.2: deep import paths and methods

There is **no `exports` map** in the package, so deep paths are plain files. A pure Node ESM import needs the `.js` extension; Vite resolves the extension-less form the plan uses. The 22 getter files below all import and export a function.

| Plan area | Deep path (`@jellyfin/sdk/lib/utils/api/<file>`) | Getter | Class |
|---|---|---|---|
| System | `system-api` | `getSystemApi` | `SystemApi` |
| Configuration (server and named) | `system-api` | `getSystemApi` | `SystemApi` (no separate class) |
| ActivityLog | `system-api` | `getSystemApi` | `SystemApi` (no separate class) |
| ClientLog | `system-api` | `getSystemApi` | `SystemApi.logFile` is `POST /ClientLog/Document` (no `ClientLogApi`) |
| Branding | `branding-api` | `getBrandingApi` | `BrandingApi` |
| User | `user-api` | `getUserApi` | `UserApi` |
| Devices | `device-api` | `getDeviceApi` | `DeviceApi` |
| ApiKey | `authentication-api` | `getAuthenticationApi` | `AuthenticationApi` (no `ApiKeyApi`) |
| ScheduledTasks | `scheduled-task-api` | `getScheduledTaskApi` | `ScheduledTaskApi` |
| Plugins | `plugin-api` | `getPluginApi` | `PluginApi` |
| Package | `plugin-api` | `getPluginApi` | `PluginApi` (no `PackageApi`) |
| LibraryStructure | `library-structure-api` | `getLibraryStructureApi` | `LibraryStructureApi` |
| Library | `library-api` | `getLibraryApi` | `LibraryApi` |
| Environment | `environment-api` | `getEnvironmentApi` | `EnvironmentApi` |
| Session | `session-api` | `getSessionApi` | `SessionApi` |
| Backup | `backup-api` | `getBackupApi` | `BackupApi` |
| LiveTv | `live-tv-api` | `getLiveTvApi` | `LiveTvApi` |
| Trickplay | `trick-play-api` | `getTrickPlayApi` | `TrickPlayApi` (note the spelling) |
| MediaSegments | `media-segment-api` | `getMediaSegmentApi` | `MediaSegmentApi` |
| Localization | `localization-api` | `getLocalizationApi` | `LocalizationApi` |
| DisplayPreferences | `display-preference-api` | `getDisplayPreferenceApi` | `DisplayPreferenceApi` (singular) |
| Image (splash, user image) | `image-api` | `getImageApi` | `ImageApi` |

Method names the plan needs (all verified in the installed generated client):

- System: `getSystemInfo`, `getSystemStorage`, `getConfiguration`, `updateConfiguration`, `getNamedConfiguration`, `updateNamedConfiguration`, `restartApplication`, `shutdownApplication`, `getServerLogs`, `getLogFile` (this one is `GET /System/Logs/Log`; do not confuse it with `logFile`, which is the client-log upload), `getLogEntries` (activity log), `getDefaultMetadataOptions`.
- Branding: `BrandingApi.getBrandingOptions`; named branding config is `SystemApi.getNamedConfiguration('branding')` / `updateBrandingConfiguration`; splash: `ImageApi.getSplashscreen` (query `tag`, `format`), `uploadCustomSplashscreen`, `deleteCustomSplashscreen`.
- API keys: `AuthenticationApi.getKeys`, `createKey`, `revokeKey` (`DELETE /Auth/Keys/{key}`).
- Tasks: `ScheduledTaskApi.getTasks`, `startTask`, `stopTask`, `updateTask` (`POST /ScheduledTasks/{id}/Triggers`).
- Plugins and packages: `PluginApi.getPlugins`, `getPluginConfiguration`, `updatePluginConfiguration`, `getPackages`, `getPackageInfo`, `installPackage`, `cancelPackageInstallation`, `getRepositories`, `setRepositories`, `getConfigurationPages`.
- Environment: `getDirectoryContents` (query `path`, `includeFiles`, `includeDirectories`), `getDrives`, `getParentPath` (`path`), `getDefaultDirectoryBrowser`, `validatePath`.
- Others: `SessionApi.getSessions`, `BackupApi.listBackups` / `createBackup` / `getBackup` (`GET /Backup/Manifest`) / `startRestoreBackup`, `LocalizationApi.getCultures` / `getLocalizationOptions` / `getParentalRatings` / `getCountries`, `DisplayPreferenceApi.getDisplayPreferences` / `updateDisplayPreferences`, `DeviceApi.getDevices` / `deleteDevice` / `getDeviceOptions` / `updateDeviceOptions`, `LibraryApi.refreshLibrary`, `UserApi.updateUserPolicy`, `ImageApi.postUserImage` / `deleteUserImage` (new `/UserImage?userId=` form; the SDK has no method for the old `/Users/{id}/Images/Primary`).

**Mismatches with `api-inventory.md`:** none. The script compared 197 inventory rows (verb, path, "SDK class.method") against the installed client and all agree. Corrections to the plan's wording instead:

1. "Configuration", "ActivityLog" and "Package" are not API classes: use `SystemApi` and `PluginApi`.
2. "ApiKey" is `AuthenticationApi`; "Trickplay" is `TrickPlayApi` with only two operations (HLS playlist and tile image under `/Videos/{id}/Trickplay/{width}/...`); trickplay settings live in `ServerConfiguration`.
3. No SDK method: `GET /Environment/NetworkShares` (and it is obsolete on the server: it logs a warning and answers `[]`). Drop NetworkShares from the folder picker.

**SDK methods that cannot send what the server needs (use `api/raw.ts` for these):**

- `PluginApi.updatePluginConfiguration(pluginId)` has **no body parameter at all** (request type holds only `pluginId`). It would POST an empty body.
- `ImageApi.uploadCustomSplashscreen(body)` and `ImageApi.postUserImage(userId, body)` take a `File` and send it with `Content-Type: image/*` as raw data; the server expects **base64 text** (4). Passing a File produces a 500.
- `options.data` does not help: the generated code overwrites `data` after merging options.

## 4. Body shapes

**`POST /Plugins/{pluginId}/Configuration`**: the body is the plugin's own configuration object as JSON (`Content-Type: application/json`), answer 204. Reading is `GET` on the same path (answers a JSON object whose shape belongs to the plugin; the one readable plugin on the throwaway server has a single boolean field). Posting the configuration plus an unknown extra field was accepted (204) but the field was **not** stored (the next GET lacked it), so plugin settings are typed server-side as well. Restoring the original left the configuration byte-identical.

**Splash screen upload**: `POST /Branding/Splashscreen` with the **base64 text** of the image as the body and `Content-Type: image/png` (or `image/*`): 204. Raw bytes were not tried for the splash (base64 was accepted at once); for the user image, raw bytes gave a 500 with a base64 format exception in the server log, so base64 is the only form. Delete: `DELETE /Branding/Splashscreen`, 204.

**User image**: `POST /UserImage?userId=<id>` with base64 text and `Content-Type: image/png`: 204, and the user's `PrimaryImageTag` appears. `DELETE /UserImage?userId=<id>`: 204, tag gone. The old `POST /Users/{id}/Images/Primary` still works with base64 (used by the test server setup) but the SDK has no method for it.

**Folder picker (`/Environment`)**:

- `GET /Environment/DirectoryContents?path=<p>&includeFiles=<bool>&includeDirectories=<bool>` answers an array of `{ Name: string, Path: string, Type: string }`, where Type is `Directory` or `File` (a `NetworkComputer`-style value exists in the enum for network shares, not seen here). With `includeFiles=false` only directories come back. A path that does not exist answers **404** with an error body (so the picker must treat 404 as "cannot open", not as an empty folder).
- `GET /Environment/Drives` answers an array of the same `{ Name, Path, Type }` shape (on this Linux server: a few mount points).
- `GET /Environment/ParentPath?path=<p>` answers a JSON string.
- `GET /Environment/DefaultDirectoryBrowser` answers 200 with an object that carries no fields on this server (the optional `Path` is absent).
- `POST /Environment/ValidatePath` with `{ Path, ValidateWriteable, IsFile }` answers 204 for an existing path and 404 for a missing one.
- `GET /Environment/NetworkShares` answers `[]` and is obsolete (see 3).

## 5. Facts

- **Slow-response fields** (in `ServerConfiguration`): `EnableSlowResponseWarning` (boolean, default true) and `SlowResponseThresholdMs` (number, default 500). **Confirmed.**
- **Activity log**: `GET /System/ActivityLog/Entries` takes `startIndex`, `limit`, `minDate`, `hasUserId`. Items come **newest first** (descending by `Date`). Paging by `startIndex`/`limit` is consistent (two pages of 3 equal one page of 6; the envelope has `Items`, `TotalRecordCount`, `StartIndex`). Extra `sortBy`/`sortOrder` parameters are ignored, so the order cannot be changed. `hasUserId=true` is the "People" filter and `hasUserId=false` the "System" filter; their totals add up to the unfiltered total. Entry fields: `Id` (number), `Name`, `Type`, `Date`, `UserId`, `Severity`, plus optional `Overview`, `ShortOverview`, `ItemId`, `UserPrimaryImageTag`. **Confirmed.**
- **Failed login**: the entry has `Type: "AuthenticationFailed"`, `Severity: "Error"`, `UserId` the all-zero GUID, `Name` of the form "Failed login attempt from <user name typed>", and an `Overview` of the form "IP address: <address>". It is written for an existing user with a wrong password; a sign-in attempt for a **user name that does not exist wrote no entry**. Other types seen: `AuthenticationSucceeded`, `SessionStarted`, `SessionEnded`, `UserCreated`, `UserDeleted`, `UserPasswordChanged`, `VideoPlayback`, `VideoPlaybackStopped`. So the "failed sign-in count" in the mockup can be kept, counting `Type == "AuthenticationFailed"` (only for known users). **Confirmed.**
- **`GET /Branding/Splashscreen`**: exists (anonymous). It answers 404 while `SplashscreenEnabled` is false, whatever was uploaded. With `SplashscreenEnabled` true it answers 200 `image/png` **in both cases**: the uploaded image (70 bytes in the test) or, when nothing is uploaded, a large generated image (about 1.4 MB here), and it still answers 200 after the custom one is deleted. A request with `format` and `tag` can answer 304. So there is **a read operation, but it cannot tell "custom splash is set"**: do not build an "is set" indicator on it (the plan's fallback applies: "Replace" and "Remove" only). **Confirmed (exists), "is set" refuted.**
- **Log files and Range**: `GET /System/Logs` answers `[{ DateCreated, DateModified, Size, Name }]`. `GET /System/Logs/Log?name=` answers 200 `text/plain`, chunked, with **no `Content-Length`** and no `Accept-Ranges`. A `Range: bytes=0-99` and a `bytes=-50` request each answered **200 with the whole file** (no 206, no `Content-Range`). `HEAD` answers 405. No token answers 401. **Range: refuted.** The plan's "download fully, tail client-side" is the only option, and with no `Content-Length` the 20 MB limit must be enforced while streaming (count bytes and abort).
- **Unknown fields in `/System/Configuration`**: **refuted.** A GET then POST with an extra field answered 204, but the field was gone on the next GET (known fields unchanged). The same holds for a named section (`xbmcmetadata`) and for plugin configuration. The server only keeps the fields it knows; the "unknown fields round-trip" rule in the plan (3.4) still protects against the client dropping fields it does not render, but the server itself discards extras. Restoring the original snapshot after each test left every configuration equal to its original.
- **Backup duration and size**: **not probed.** The test server's database is several MB and the API has no delete for a backup, so creating one would leave an unrevertable file. The SDK shows `POST /Backup/Create` (body `{ Metadata, Trickplay, Subtitles, Database }`, all booleans), `GET /Backup` (list; empty here), `GET /Backup/Manifest?path=`, `POST /Backup/Restore`. The manifest has `ServerVersion`, `BackupEngineVersion`, `DateCreated`, `Path`, `Options`, and **no size field**, which agrees with the plan dropping backup size.
- **"Open connections end at once" on disable** (section 6 of the plan): **not probed** (it needs a live playing session).

## 6. Overview shapes (field names and types only)

**`GET /System/Info`**: `Id`, `ServerName`, `Version`, `ProductName`, `OperatingSystem`, `OperatingSystemDisplayName`, `SystemArchitecture`, `LocalAddress`, `StartupWizardCompleted`: string/boolean as named (strings except the boolean); `WebSocketPortNumber`: number; `CompletedInstallations`: array; `CanSelfRestart`, `CanLaunchWebBrowser`, `HasPendingRestart`, `HasUpdateAvailable`, `IsShuttingDown`, `SupportsLibraryMonitor`: boolean; `ProgramDataPath`, `WebPath`, `ItemsByNamePath`, `CachePath`, `LogPath`, `InternalMetadataPath`, `TranscodingTempPath`, `EncoderLocation`: string; `CastReceiverApplications`: array of `{ Id: string, Name: string }`. **Pending restart: `HasPendingRestart`. Newer version: `HasUpdateAvailable`** (a boolean only; it is `false` here, deprecated in the SDK, and there is no "latest version" field, so the attention item can only say "an update is available", with no version number). `GET /System/Info/Public` (anonymous) is the subset `LocalAddress`, `ServerName`, `Version`, `ProductName`, `OperatingSystem`, `Id`, `StartupWizardCompleted`.

**`GET /System/Info/Storage`** (present on 10.11.11): `ProgramDataFolder`, `WebFolder`, `ImageCacheFolder`, `CacheFolder`, `LogFolder`, `InternalMetadataFolder`, `TranscodingTempFolder`: each a folder object; `Libraries`: array of `{ Id: string, Name: string, Folders: [folder object] }`. A folder object is `{ Path: string, FreeSpace: number (bytes), UsedSpace: number (bytes), StorageType: string|null ("Fixed" here), DeviceId: string|null }`. Here every folder reported a **distinct** `DeviceId` (15 folders, 15 ids), so "group by `DeviceId`" will not merge anything on this server; on a real host several folders can share one.

**`GET /Sessions`** (an array; observed while two sessions existed, nested objects from the SDK type where nothing was playing): `Id`, `UserId`, `UserName`, `Client`, `DeviceName`, `DeviceId`, `ApplicationVersion`, `RemoteEndPoint`, `LastActivityDate`, `LastPlaybackCheckIn`, `IsActive`, `SupportsRemoteControl`: strings and booleans as named (dates are ISO strings); `PlayState`: `{ PositionTicks: number|null, CanSeek, IsPaused, IsMuted: boolean, VolumeLevel: number|null, AudioStreamIndex: number|null, SubtitleStreamIndex: number|null, MediaSourceId: string|null, PlayMethod: string, RepeatMode: string, PlaybackOrder: string, LiveStreamId: string|null }`; `Capabilities`: `{ PlayableMediaTypes: array, SupportedCommands: array, SupportsMediaControl, SupportsPersistentIdentifier: boolean }`; `AdditionalUsers`: array; `PlayableMediaTypes`: array; `NowPlayingItem` and `NowViewingItem`: a `BaseItemDto`, **absent unless playing/viewing** (not observed here); `TranscodingInfo`: absent unless transcoding (not observed here). Per the SDK type, `TranscodingInfo` is `{ AudioCodec, VideoCodec, Container: string|null, IsVideoDirect, IsAudioDirect: boolean, Bitrate, Framerate, CompletionPercentage, Width, Height, AudioChannels: number|null, HardwareAccelerationType: string, TranscodeReasons: string[] }`, so `CompletionPercentage` exists as a nullable number (0 to 100). `TranscodeReasons` values: ContainerNotSupported, VideoCodecNotSupported, AudioCodecNotSupported, SubtitleCodecNotSupported, AudioIsExternal, SecondaryAudioNotSupported, VideoProfileNotSupported, VideoLevelNotSupported, VideoResolutionNotSupported, VideoBitDepthNotSupported, VideoFramerateNotSupported, RefFramesNotSupported, AnamorphicVideoNotSupported, InterlacedVideoNotSupported, AudioChannelsNotSupported, AudioProfileNotSupported, AudioSampleRateNotSupported, AudioBitDepthNotSupported, ContainerBitrateExceedsLimit, VideoBitrateNotSupported, AudioBitrateNotSupported, UnknownVideoStreamInfo, UnknownAudioStreamInfo, DirectPlayError, VideoRangeTypeNotSupported, VideoCodecTagNotSupported, StreamCountExceedsLimit, VideoRotationNotSupported. **Not verified live: the nested `NowPlayingItem` and `TranscodingInfo` shapes (no playback was started on purpose).** The play position is `PlayState.PositionTicks` (100 ns ticks) and the length is `NowPlayingItem.RunTimeTicks`.

**`GET /ScheduledTasks`** (array, 20 tasks here): `Id`, `Key`, `Name`, `Description`, `Category`: string; `IsHidden`: boolean; `State`: string (`Idle` seen; the SDK enum also has `Cancelling` and `Running`); `CurrentProgressPercentage`: number, **absent while the task is idle** (not `null`); `LastExecutionResult`: `{ StartTimeUtc: string, EndTimeUtc: string, Status: string, Name: string, Key: string, Id: string }` plus `ErrorMessage` and `LongErrorMessage` (strings, absent when there was no error); `Status` values seen: `Completed` (the SDK enum also has `Failed`, `Cancelled`, `Aborted`); `Triggers`: array of `{ Type: string, IntervalTicks?: number, TimeOfDayTicks?: number, DayOfWeek?: string, MaxRuntimeTicks?: number }`; `Type` values seen: `IntervalTrigger`, `StartupTrigger`, `DailyTrigger` (the enum also has `WeeklyTrigger`). Ticks are 100 ns units. A task that never ran has no `LastExecutionResult`.

**`GET /System/ActivityLog/Entries`**: `{ Items: [entry], TotalRecordCount: number, StartIndex: number }`; entry `{ Id: number, Name: string, Type: string, Date: string (ISO), UserId: string, Severity: string ("Information" or "Error" seen), Overview?: string, ShortOverview?: string, ItemId?: string, UserPrimaryImageTag?: string }`. Session-style entries have an `Overview` of the form "IP address: <address>" (a remote address: the build must treat it as sensitive and not copy it into logs or reports).

## 7. Differences expected on Jellyfin 12 (from documents, not run)

No Jellyfin 12 server was run, and the installed SDK (1.0.2) is generated from the 10.11 OpenAPI document: it contains **no 12.x types**, so the SDK itself gives no 12.x evidence. What the repository's documents say:

- **WebSocket token name**: `docs/spec/admin/api-inventory.md` (section on WebSocket messages) records, from the server source, that the token is read from the `Authorization` header or from the `ApiKey` / `api_key` query string, with legacy names gated by "legacy authorization" (its own note: the gating is unverified). The task brief says Jellyfin 12 switches legacy sign-in off. Expect `api_key` (and the legacy `X-Emby-Token` headers) to be refused on 12; `ApiKey=` is accepted on 10.11 and is the form the build uses. Not run on 12.
- **`HasUpdateAvailable`** is marked deprecated in the 10.11 SDK; it may disappear on 12. Overview's "newer version" attention item must tolerate the field being absent.
- **`GET /Environment/NetworkShares`** is already obsolete on 10.11 (server warning); expect it gone on 12. It is not used.
- **Splash screen read** and the **configuration round trip** rules come from the server's typed configuration classes, which are unlikely to change; the "extra fields are dropped" result is expected to hold.
- `docs/DECISIONS.md` (A-39) notes that upstream treats servers below 12.0.0 as "will not be supported soon"; that is about the TV app's warning, not about API differences.

I have no release-note text for 12.0 in the repository, so I am not claiming further differences.

## Writes made to the throwaway server (all reverted unless stated)

| Write | Reverted? | Proof in the run |
|---|---|---|
| Plugin configuration of the first plugin: unknown field added, then original posted | Yes | the configuration read back equals the original snapshot |
| `POST /System/Configuration`: unknown field added, then original posted | Yes | read back equals the original snapshot (53 top-level fields) |
| `POST /System/Configuration/xbmcmetadata`: same | Yes | equals the original; `HasPendingRestart` stayed false |
| Branding configuration `SplashscreenEnabled` set true, then original posted | Yes | read back equals the original |
| Splash image uploaded, then deleted (twice, once with the option enabled) | Yes | deleted with 204; the read answers 404 again with the original branding setting |
| Test user `wholphin-e2e-probe-user` created, image set and deleted, user deleted | Yes | `GET` of that user answers 404 afterwards |
| Sign-ins by the admin test account and the plain test user (devices `wholphin-e2e-probe*`) | Yes | devices deleted; the probe token then answers 401 |
| Activity log rows: sign-ins, session starts and ends, one failed sign-in for a known user, one for an unknown name (no row), the test user's create/password/delete | **No** (the API has no delete for activity rows) | about 25 small rows per run; the script was run three times in total, plus two short WebSocket debugging runs |

Not done, on purpose: no restart or shutdown, no backup, no task started, no plugin installed, no playback, no recording or timer, nothing contacted except the throwaway server.
