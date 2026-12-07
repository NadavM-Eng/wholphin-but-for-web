# Plugins, Maintenance, Live TV and Network: what is real (research for the designer, 2026-12-05)

Measured on the admin test server (Jellyfin **10.11.11**), plus the source of jellyfin-web and the server where noted. Nothing here is app code. Earlier inventory of the stock dashboard: `docs/spec/admin/jellyfin-web-dashboard.md` sections 3.15–3.24.

**About Jellyfin 12.** The published "stable" API description (api.jellyfin.org) is now version **12.4.0**, and "unstable" is 13.0.0. Our test servers and the builds so far are 10.11.x. A full comparison was not possible: the 12.x source was not found under the usual branch and tag names, and only the first part of the 12.4 description could be read. One visible change: creating an API key (`POST /Auth/Keys`) returns the new key on 12.4 (200 with a body) instead of 204. **Before the plugin pages are built, check them once on a 12.x test server** if the owner plans to move to 12.

---

## 1. The plugin lifecycle (10.11.11)

### Endpoints

| What | Call | Notes |
|---|---|---|
| Installed plugins | `GET /Plugins` | `PluginInfo[]` |
| Catalogue (all repositories) | `GET /Packages` | `PackageInfo[]`, 34 entries from the official repository |
| One package | `GET /Packages/{name}?assemblyGuid=` | |
| Install (also: update or downgrade) | `POST /Packages/Installed/{name}?assemblyGuid=&version=&repositoryUrl=` | 204; no body |
| Cancel a running install | `DELETE /Packages/Installing/{packageId}` | |
| Enable / disable | `POST /Plugins/{id}/{version}/Enable`, `.../Disable` | |
| Uninstall | `DELETE /Plugins/{id}/{version}` | 204 |
| Plugin image | `GET /Plugins/{id}/{version}/Image` | anonymous; only when `HasImage` |
| Plugin settings (JSON) | `GET` / `POST /Plugins/{id}/Configuration` | see section 2 |
| Repositories | `GET /Repositories`, `POST /Repositories` (the whole list) | `{ Name, Url, Enabled }` |
| Settings pages | `GET /web/ConfigurationPages`, `GET /web/ConfigurationPage?name=` | section 2 |
| Pending installs and restart | `GET /System/Info` → `HasPendingRestart`, `CompletedInstallations[]` | |

### Data

- `PluginInfo`: `Name`, `Version` ("17.0.0.0"), `ConfigurationFileName`, `Description`, `Id` (32 hex digits, no dashes), `CanUninstall` (false for the five built-ins: AudioDB, MusicBrainz, OMDb, Studio Images, TMDb), `HasImage`, `Status`.
- `Status` values: `Active`, `Restart` (installed or changed, waits for a restart), `Disabled`, `Malfunctioned` (failed to load), `NotSupported` (built for another server version), `Superseded` (an older copy replaced by a newer one), `Deleted`.
- `PackageInfo` (catalogue): `name`, `description`, `overview`, `owner`, `category` (Administration, General, Anime, Books, LiveTV, MoviesAndShows, Music, Subtitles), `guid`, `imageUrl` (on the repository's host, not the server), `versions[]`.
- `VersionInfo`: `version`, `VersionNumber`, `changelog` (Markdown, with author handles and links), `targetAbi` (the oldest server version it needs, for example "10.11.5.0"), `sourceUrl`, `checksum`, `timestamp`, `repositoryName`, `repositoryUrl`. A package lists **every** version back to old server versions (Webhook: 16 versions, targets 10.7 to 10.11), so "compatible" has to be worked out by comparing `targetAbi` with the server's version.
- `CompletedInstallations[]` (after an install, before the restart): `Guid`, `Name`, `Version`, `Changelog`, `SourceUrl`, `Checksum`, `PackageInfo`.

### What happens, observed

- **Install**: 204 at once; the plugin appears with `Status: "Restart"`, and `HasPendingRestart` turns true. After a restart (13 s on the test server) it is `Active` and its settings pages are listed.
- **Uninstall**: 204; the plugin **disappears from the list at once**, and `HasPendingRestart` turns true until the restart.
- **Updates**: there is no "update available" field. Compare the installed `Version` with the newest compatible catalogue version. The server updates plugins by itself: the scheduled task **"Update Plugins"** runs at startup and every 24 hours. Updating by hand means installing the newer version.
- **Third-party repositories**: the stock web asks for confirmation before installing from any repository other than the official one.
- **Restart needed**: our restart line already names installed and changed plugins (`restartReasons`).
- **Images**: an installed plugin's image comes from the server. A catalogue entry's image comes from the repository's host, so our production CSP must allow that host, or the image has to be proxied or left out.

### What the designer can draw on

- **Installed list** with status: active, needs restart, disabled, failed (`Malfunctioned`), not supported, built-in (cannot be removed), and an update available.
- **Catalogue**: categories, search, owner, the repository it comes from, installed or not.
- **Plugin page**: description, the version history with changelogs (Markdown), compatibility per version, and the actions (install, update, choose another version, enable or disable, uninstall), plus the restart that follows.
- **Repositories**: list, add (name and URL), remove, and a third-party warning.
- **Settings**: section 2.

---

## 2. Plugin settings pages

### How they are served

- `GET /web/ConfigurationPages` lists every file a plugin offers, not only pages: Playback Reporting lists 14 entries (HTML pages, their `.js`, and `Chart.bundle.min.js`). Fields: `Name`, `DisplayName`, `PluginId`, `EnableInMainMenu` (false for every plugin on the test server), optionally `MenuSection` and `MenuIcon`.
- `GET /web/ConfigurationPage?name=` returns the HTML or JS. It is **public** (works without signing in) and sends `Access-Control-Allow-Origin: *`, so our app can fetch a page and its script from its own address.
- The test server sends **no** `X-Frame-Options` and no CSP on jellyfin-web. A reverse proxy in front of the server may add them: check this before relying on framing.

### Five real pages

| Plugin | Size | Style | What it uses |
|---|---|---|---|
| Chapter Segments Provider | 5 KB HTML | inline script | `ApiClient.getPluginConfiguration`, `updatePluginConfiguration`; `Dashboard.showLoadingMsg`, `hideLoadingMsg`, `processPluginConfigurationUpdateResult`; `emby-input`, `emby-button`; `${Save}` text keys |
| Fanart | 1 KB HTML + 1 KB module | `data-controller="__plugin/fanartjs"` (ES module, `export default function (view)`) | the same two config calls and three Dashboard helpers; `emby-input`, `emby-linkbutton` |
| TMDb (built-in) | 11 KB HTML | inline script | the same, plus `ApiClient.getUrl`, `ApiClient.fetch` (to read image sizes), `Dashboard.alert`; `emby-select`, `emby-checkbox`, `data-require` |
| Playback Reporting | several pages + modules + Chart.js | controller modules | `ApiClient.getNamedConfiguration` and `updateNamedConfiguration`, functions it adds to `ApiClient` itself, `LibraryMenu.setTabs` (its own tab bar), `Dashboard.DirectoryBrowser` (folder picker) |
| Webhook | 16 KB HTML (14 `<template>`s) + 41 KB module | controller module | config calls, `ApiClient.getUsers`, `innerHTML`; 35 `emby-input`, 18 `emby-checkbox`, 4 `emby-select`; nested lists of destinations |

What they all expect from jellyfin-web:
- `window.ApiClient` (the legacy client) and `window.Dashboard`;
- sometimes `LibraryMenu`;
- `data-role="page"` with `viewshow` / `pageshow` events;
- the `__plugin/` module loader;
- the `emby-*` custom elements (they draw their own label from a `label` attribute);
- jellyfin-web's CSS classes;
- `${Key}` placeholders translated from jellyfin-web's strings.

### The plugin's JSON settings

`GET /Plugins/{id}/Configuration` returns the settings object (TMDb: `TmdbApiKey`, `IncludeAdult`, `MaxCastMembers`…; Chapter Segments: five strings; Webhook: nine lists of destinations).

**10.11 leaves out properties whose value is null.** Fanart returns `{}` although its page edits `PersonalApiKey`; TMDb's `BackdropSize`, `LogoSize` and others are missing until set. There are no labels, no help text, no list of allowed values, and no schema endpoint.

### The options

**(a) Run the plugin's own page with a compatibility layer**
- **What works:** the common subset covers the official plugins seen: get/update settings, the loading overlay, the "saved" message, alerts, `emby-input/select/checkbox/button`, text keys. We draw those elements and classes in our own look, so the page looks like design D.
- **What has to be built:**
  - the `__plugin/` module loader;
  - the page events;
  - a folder picker for `DirectoryBrowser` (we have `FolderBrowser`);
  - tabs for `LibraryMenu.setTabs`;
  - jellyfin-web's English strings for `${Key}`;
  - extras some plugins add to `ApiClient` themselves.
- **Security:** in our own page a plugin's script would run on our origin and could read everything stored there: the Jellyfin sign-ins of every saved server, and the Seerr session. That is not acceptable. The safe form is a **sandboxed frame** (`sandbox="allow-scripts allow-forms"`, no `allow-same-origin`, so it has an opaque origin and no access to our storage) holding the page and our layer. Its `ApiClient` asks the parent through `postMessage`, the parent makes the calls to the current server only, and the token never enters the frame. The plugin then has the same power it has in jellyfin-web (it acts as the admin who opened it), and nothing more.
- **Effort:** large, but it can grow plugin by plugin, starting with the official ones.

**(b) An iframe of the server's own jellyfin-web**
- **What works:** every plugin page, exactly as upstream.
- **What breaks:**
  - In production our app has its own address, so the frame is cross-origin. jellyfin-web keeps its own sign-in on the server's address, so the admin signs in again inside the frame (our token cannot be handed over).
  - The frame shows jellyfin-web's own header, menus and theme, not ours.
  - A reverse proxy that sends `X-Frame-Options` blocks it entirely.
  - Our CSP needs `frame-src` for the server.
- **Security:** the page stays on the server's origin, which is fine.
- **Effort:** small. The experience is poor.

**(c) A generic editor of the JSON settings**
- **What works:** flat settings (Chapter Segments, MusicBrainz, most of TMDb): switches, numbers, text.
- **What breaks:**
  - Fields that are not set yet are invisible (nulls are dropped).
  - Labels are guessed from property names ("TmdbApiKey").
  - There are no drop-down choices (TMDb's image sizes come from an API call in its page).
  - Nested lists (Webhook, Playback Reporting) are unusable, and a wrong type can be saved.
- **Effort:** small to medium. It fits only as an "Advanced: raw settings" fallback.

**(d) Link to the server's own page**
- **What works:** always.
- **The catch:** it leaves our app and needs the server's public address. The admin may have to sign in there.
- **Effort:** trivial.

### Recommendation

- **Native pages for everything that is not a plugin's own settings:** installed list, catalogue, plugin page with versions and changelogs, install, update, enable or disable, uninstall, repositories, restart. No plugin code runs for these.
- **Plugin settings: (a) in a sandboxed frame**, drawn in our look, as the main way, built against the official plugins first.
- **Always, beside it, (d):** "Open in the server's dashboard", for any page our layer does not handle yet.
- **For a plugin with no page:** (c) behind "Advanced".
- **Not (b):** a second sign-in, a foreign look, and it can be blocked by the proxy.

For the designer, the settings part of a plugin page is a framed area in which standard fields (text, number, switch, drop-down, folder, lists) appear in our style. Next to it: a small "Open in the server's dashboard" link, and a "This plugin has no settings page" state. A failed or unsupported plugin shows its status and the way out (update, disable, uninstall). There is no settings area while it waits for a restart.

---

## 3. Maintenance, Live TV, Network

### Maintenance

- **Scheduled tasks** (23 on the test server; categories Library, Maintenance, Application, Live TV, and plugin ones such as "Playback Reporting").
  - `TaskInfo` fields: `Name`, `State`, `Id`, `Key`, `Category`, `Description`, `IsHidden`, `CurrentProgressPercentage`, `LastExecutionResult` (`StartTimeUtc`, `EndTimeUtc`, `Status`), `Triggers[]`.
  - Trigger fields: `Type` = `DailyTrigger`, `WeeklyTrigger`, `IntervalTrigger` or `StartupTrigger`, plus `TimeOfDayTicks`, `DayOfWeek`, `IntervalTicks`, `MaxRuntimeTicks`.
  - Start: `POST /ScheduledTasks/Running/{id}`. Stop: `DELETE` on the same path. Triggers: `POST /ScheduledTasks/{id}/Triggers` (replaces the whole list).
  - Live progress through the socket (`ScheduledTasksInfo`), as the Overview already uses.
  - Some tasks have no trigger at all ("Clean Activity Log", "User data cleanup").
- **Logs**: `GET /System/Logs` (`Name`, `Size`, `DateCreated`, `DateModified`; 2 files on the test server) and `GET /System/Logs/Log?name=` (the whole text; files can be large, and the server ignores ranges). The slow-response warning (`EnableSlowResponseWarning`, `SlowResponseThresholdMs`) is in the server configuration.
- **Backups** (10.11):
  - `GET /Backup` (empty on the test server). Each `BackupManifestDto` has `ServerVersion`, `BackupEngineVersion`, `DateCreated`, `Path`, `Options`; there is no size.
  - `POST /Backup/Create` with `{ Metadata, Subtitles, Trickplay }`; the database is always included.
  - `GET /Backup/Manifest?path=`.
  - `POST /Backup/Restore` with `{ ArchiveFileName }`.
  - Restore makes the server unusable until it has restarted. It needs the strongest confirmation (typed), and our tests only ever mock it.
  - No delete, download or upload.
  - A backup with metadata and trickplay can be very large: the page should warn about disk space, and our tests must never create one on a shared server.
- **Activity cleanup**: `ActivityLogRetentionDays` (30) in the server configuration, and the task "Clean Activity Log" (no trigger by default). The other cleanup tasks are cache, logs, transcodes, collections and playlists, and user data.

### Live TV

- **Named configuration `livetv`** (`GET`/`POST /System/Configuration/livetv`), keys:
  - `TunerHosts`, `ListingProviders`;
  - `PrePaddingSeconds`, `PostPaddingSeconds`;
  - `EnableRecordingSubfolders`, `EnableOriginalAudioWithEncodedRecordings`, `MediaLocationsCreated`;
  - `RecordingPostProcessorArguments`, `SaveRecordingNFO`, `SaveRecordingImages`;
  - plus the paths and `GuideDays`, which only appear once they are set (nulls dropped).
- **Tuners**:
  - Types: `GET /LiveTv/TunerHosts/Types` (HD Homerun, M3U).
  - Fields: `Id`, `Url`, `Type`, `FriendlyName`, `ImportFavoritesOnly`, `AllowHWTranscoding`, `AllowFmp4TranscodingContainer`, `AllowStreamSharing`, `FallbackMaxStreamingBitrate`, `EnableStreamLooping`, `TunerCount`, `IgnoreDts`, `ReadAtNativeFramerate`.
  - Calls: add or edit `POST /LiveTv/TunerHosts`, remove `DELETE /LiveTv/TunerHosts?id=`, find devices `GET /LiveTv/Tuners/Discover`.
- **Guide providers**:
  - Fields: `Id`, `Type`, `Path`, `EnabledTuners`, `EnableAllTuners`, `NewsCategories`, `SportsCategories`, `KidsCategories`, `MovieCategories`, `ChannelMappings`.
  - Types: XMLTV (a file or URL) and Schedules Direct (sign-in with a user name and password, checked by the server).
  - Calls: add `POST /LiveTv/ListingProviders`, remove `DELETE /LiveTv/ListingProviders?id=`. Channel mapping: `GET /LiveTv/ChannelMappingOptions?providerId=`, `POST /LiveTv/ChannelMappings`.
  - "Refresh guide" is the `RefreshGuide` task.
- **Recording settings** (the DVR page): guide days, recording paths (default, movies, series), start early / stop late (minutes), post-processing program and arguments, save NFO, save images.
- **Never** recordings, timers or series timers: we do not create them, and our tests do not touch them. The test server already has one tuner and one guide provider as test fixtures.

### Network

- **Named configuration `network`**, keys:
  - `BaseUrl`, `EnableHttps`, `RequireHttps`, `CertificatePath`, `CertificatePassword`;
  - `InternalHttpPort`, `InternalHttpsPort`, `PublicHttpPort`, `PublicHttpsPort`;
  - `AutoDiscovery`, `EnableUPnP`, `EnableIPv4`, `EnableIPv6`, `EnableRemoteAccess`;
  - `LocalNetworkSubnets`, `LocalNetworkAddresses`, `KnownProxies`;
  - `IgnoreVirtualInterfaces`, `VirtualInterfaceNames`;
  - `EnablePublishedServerUriByRequest`, `PublishedServerUriBySubnet`;
  - `RemoteIPFilter`, `IsRemoteIPFilterBlacklist`.
- **What a change can break** (the page has to say so before saving, and most of these need a restart):
  - **Ports, base URL, HTTPS, "require HTTPS"**: the server moves; this panel, every app and the reverse proxy lose it until they are pointed at the new address.
  - **Bind to local addresses** (`LocalNetworkAddresses`): the server may stop answering on the address in use. The stock web asks first.
  - **Known proxies and LAN networks**: wrong values make remote people look local or the other way round (bitrate limits, remote access rules), and they can lock people out.
  - **Remote access off, or the IP filter**: remote people are cut off, possibly including the admin using this panel.
  - **Certificate path and password**: a wrong one stops HTTPS from starting.
- **Validations the stock page makes**:
  - public HTTP ≠ public HTTPS port;
  - internal HTTP ≠ internal HTTPS port;
  - at least one of IPv4 and IPv6;
  - a certificate when HTTPS is on.
- **Suggested for the design**: show the address the panel is using now, mark every field that needs a restart, and on save list what may break, with the strongest confirmation for ports, base URL, HTTPS, bind addresses and remote access.

---

## What was done on the test server

- Installed **Fanart** 14.0.0.0 and **Webhook** 21.0.0.0 from the official catalogue to study their pages, restarted, then uninstalled both and restarted again.
- The test server has the same plugins as before: AudioDB, Chapter Segments Provider, MusicBrainz, OMDb, Playback Reporting, Studio Images, TMDb.
- No Live TV recordings or timers, no backups, no network changes.
