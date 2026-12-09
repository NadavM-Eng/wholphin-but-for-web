<!-- Study: default settings for everyone, per-user presets and "Preview as user" for Wholphin Web, with Jellyfin 10.11 facts, options, a recommended design, ranked follow-on ideas and an effort estimate. Research only; no code was changed. -->

# Default settings for everyone, presets, and "Preview as user"

Status: study, written 2026-12-08. Nothing here is built. The owner asked for it as a written study with an estimate, not for now.

**The request, in short.** Set default settings once so a new user starts with them. Optionally set them per user or per group, which matters for the Hebrew-speaking users (interface language, subtitle language, subtitle mode, subtitle look). Keep it modular, offer a way to preview what a user will see, and think beyond the first need. It must not depend on Docker: the live site runs natively on Windows.

**The short answer.** Jellyfin has part of this, not all of it.
- It has per-user settings that an administrator can edit for someone else: the user's configuration (audio and subtitle language, subtitle mode, auto-play and a few others) and per-user, per-app "display preferences" documents stored on the server.
- It has no server-wide defaults for new users, no template user, no presets and no per-user interface language. Every new account starts from values fixed in the server code. A Jellyfin core-team member confirmed this on the forum (section 1.5).
- So Wholphin Web can build the rest on top of what Jellyfin already stores, with no new server component: the administrator's browser writes the chosen values into each user's server-side records. A small optional addition to our own Node server makes it automatic for accounts created anywhere.

---

## 1. Facts (Jellyfin 10.11)

How these were checked: the Jellyfin server source at tag `v10.11.0` (files listed in section 10), the OpenAPI document served by the throwaway test server (Jellyfin 10.11.11), the `@jellyfin/sdk` 1.0.2 models in `node_modules`, and the existing admin inventory (`docs/spec/admin/api-inventory.md`, which verified the same permission helpers against the `release-10.11.z` source). Nothing was written to any server. "Unverified" marks the few points that need a live check.

### 1.1 A user's configuration (`UserConfiguration`)

Fields in 10.11 (OpenAPI schema `UserConfiguration`, SDK `user-configuration.d.ts`):

| Field | What it does | Default for a new user (server code) |
|---|---|---|
| `AudioLanguagePreference` | preferred audio language (three-letter code) | empty |
| `SubtitleLanguagePreference` | preferred subtitle language | empty |
| `SubtitleMode` | `Default`, `Always`, `OnlyForced`, `None`, `Smart` | `Default` |
| `PlayDefaultAudioTrack` | prefer the track flagged default | on |
| `RememberAudioSelections`, `RememberSubtitleSelections` | remember the last choice | on, on |
| `EnableNextEpisodeAutoPlay` | auto-play the next episode | on |
| `HidePlayedInLatest` | hide watched items in "Latest" | on |
| `DisplayMissingEpisodes`, `DisplayCollectionsView` | show missing episodes, show a Collections view | off, off |
| `OrderedViews`, `MyMediaExcludes`, `LatestItemsExcludes`, `GroupedFolders` | library order and exclusions on home screens | empty |
| `EnableLocalPassword` | separate password inside the home network | off |
| `CastReceiverId` | chosen Chromecast receiver | empty |

There is no interface-language field and no metadata-language field per user. (Titles and overviews come in the library's metadata language, which is set per library or server-wide, never per user.)

**Writing it.** The documented route in 10.11 is `POST /Users/Configuration?userId=<id>` with the whole `UserConfiguration` as the body (SDK: `getUserApi(api).updateUserConfiguration({ userId, userConfiguration })`). The older `POST /Users/{userId}/Configuration` still works but is marked obsolete and hidden from the API document ("Kept for backwards compatibility", `UserController.cs`). The server copies every field from the body (`UserManager.UpdateConfigurationAsync`), so a write must start from a fresh copy (`GET /Users/{id}`, change, post back), as the admin panel's `configQueue` already does for policies.

**Who may write it** (`RequestHelpers.AssertCanUpdateUser`): an administrator may update anyone. A user may update only themselves, and only while their policy has `EnableUserPreferenceAccess` on (on by default). Failure is 403. This is the one server-enforced "lock" Jellyfin offers: turning `EnableUserPreferenceAccess` off for a user stops them changing their own audio/subtitle language and subtitle mode in any app. It does not lock display preferences (1.2).

**Who reads it.** The server uses these values when it picks tracks for clients that leave the choice to it. jellyfin-web, the official Android TV app and Wholphin all read them. Wholphin (and our port) treats them as the "Use your profile setting" value under its own per-user override (`preferredAudioLang`, `preferredSubtitleLang`, `subtitleMode`; spec 06 section 3.6; `src/features/playback/engine/streamChoice.ts`).

### 1.2 Display preferences (`/DisplayPreferences/{id}?userId=&client=`)

- A document per user, per id and per client name. The id is hashed (`displayPreferencesId.GetMD5()` unless it is a GUID). Each document carries a few typed fields and `CustomPrefs`, a string-to-string map (`DisplayPreferencesController.cs`).
- **Who may read and write**: `RequestHelpers.GetUserId(User, userId)`. Without `userId`, the caller's own. With another user's id, only an administrator; anyone else gets 403. So **an administrator can read and write any user's documents; a user can read and write only their own; a user can never read anyone else's**, the administrator's included.
- **A write replaces the whole map.** `SetCustomItemDisplayPreferences` deletes every stored key of that document and inserts the posted ones (`DisplayPreferencesManager.cs`). Writers must read, change and post back under a lock. `src/features/common/displayPreferences.ts` already does this for the TV app's document.
- **A read can write.** A GET for a document that does not exist creates it with defaults (`DisplayPreferencesManager.GetDisplayPreferences`). Harmless, but it means an administrator "only looking" at a user's document leaves an empty row behind.
- **Reserved key names.** The controller takes `homesection0..N`, `chromecastVersion`, `skipBackLength`, `skipForwardLength`, `enableNextVideoInfoOverlay`, `tvhome` and `dashboardTheme` out of `CustomPrefs` into typed fields, parsing them with `int.Parse`, `bool.Parse` or `Enum.Parse` (a bad value throws). Keys starting `landing-` are validated as view types. Our own keys must avoid all of these.
- No size limit was found in the controller or manager (the database entity was not checked). The TV app already keeps its whole home layout JSON in one value.

Who uses which document today:

| Document (id / client) | Written by | Content |
|---|---|---|
| `default` / `Wholphin` | Wholphin TV and Wholphin Web | `home_settings` (home rows JSON), `removeNextUp` |
| `usersettings` / `emby` | jellyfin-web **and** the official Android TV app | skip lengths, `homesection0..9`, `dashboardTheme`, `useEpisodeImagesInNextUpAndResume`, ... (`userSettings.js`; androidtv `UserSettingPreferences.kt`) |

jellyfin-web keeps most of its settings in the browser only: interface language, date format, theme, subtitle appearance, backdrops, theme songs, Next Up limits (`userSettings.js` calls `set(name, value, false)` for each of these).

**So: yes, Wholphin Web can keep its own preferences in a display-preferences document**, and they will follow the user to every browser. **Yes, an administrator can write them for someone else.** No, a normal user cannot read a document that holds settings "for everyone", because everyone else's documents are closed to them. That last point shapes the design (section 3).

### 1.3 Defaults for new users, templates

- `POST /Users/New` (administrators only) calls `UserManager.CreateUserAsync`, which builds the user from the constructor defaults in `User.cs` (table in 1.1) and `AddDefaultPermissions()` / `AddDefaultPreferences()`. Nothing is read from a template user or from the server configuration. It publishes a `UserCreatedEventArgs` event, which only server plugins can see.
- There is no server setting for new-user defaults, no "copy from user", and no preset concept for configuration, display preferences or policy.
- The first user, made by the setup wizard, gets only the administrator, deletion and remote-control permissions on top.

### 1.4 Server language and branding

- `ServerConfiguration.UICulture` (chosen in the setup wizard) is the language of the **server's own** texts: `LocalizationManager.GetLocalizedString(phrase)` uses it when no culture is given (activity log lines, notifications, generated names). No client uses it as the default interface language. Any signed-in user can read it (`GET /System/Configuration` needs only a sign-in; writes need an administrator).
- Branding (`GET /Branding/Configuration`, no sign-in needed): `LoginDisclaimer`, `CustomCss`, `SplashscreenEnabled`. `CustomCss` is CSS for jellyfin-web. Wholphin Web shows none of it today outside the admin panel.
- Server-side plugin configuration (`/Plugins/{id}/Configuration`) is administrator-only for reads and writes, so a plugin that wants to serve settings to every user must expose its own endpoint.

### 1.5 How others handle defaults

| Client / tool | What it does |
|---|---|
| Jellyfin server | Fixed code defaults; per-user configuration editable by administrators; no template. A community moderator and then a core-team member answered on the forum (2023) that custom defaults for new users are not supported and pointed to a feature request. |
| jellyfin-web | Settings mostly per browser; a few in the `usersettings`/`emby` document. No administrator defaults. |
| Official Android TV app | Shares jellyfin-web's `usersettings`/`emby` document for skip lengths and home sections; the rest is local. |
| Wholphin (upstream TV app) | App preferences are per device (spec 06 section 1); per-user items are languages, subtitle mode, UI language (local database) and home layout (server document). Administrator defaults exist only through the optional companion server plugin `jellyfin-plugin-wholphin`: a default home layout (`GET /wholphin/homesettings`) and a shared Seerr login (`GET /wholphin/seerrsettings`), both read by every user (`W/services/ServerPluginApi.kt`). The plugin's README calls it work in progress. |
| jfa-go (sign-up tool) and its predecessor jellyfin-accounts | An administrator picks an existing account as the template; new sign-ups get its policy, configuration and display preferences copied. "Profiles" let different invites use different templates. |
| Emby | Has a "copy settings from user" option; users are asking for it to cover more (home layout, subtitles). |
| Plex | Managed users get a "restriction profile" preset (younger kid, older kid, teen). |

The common pattern is a **template copied at creation**. Nobody offers live layered defaults or a preview.

### 1.6 Where Wholphin Web keeps preferences today

- 110 preference keys, generated from `docs/spec/preferences.json` into `src/stores/preferences.gen.ts` by `tools/gen-preferences.ts`.
- **98 keys are per browser**, shared by every user who signs in on it: localStorage `wholphin.prefs.app.v1`, holding only values that differ from the built-in default (upstream AppPreferences are device-global).
- **12 keys are per user**: localStorage `wholphin.prefs.user.v1.<server>:<user>` (UI language, preferred audio/subtitle language, subtitle mode, search options, the six calendar settings).
- Other per-user things live in their own localStorage keys: drawer pins, library sort/filter, remembered tabs, collection options, photo display, the home layout's local copy and its chosen source.
- On the server: only the TV app's `default`/`Wholphin` document (home layout, removed from Next Up), plus the user's Jellyfin configuration, which is read but never written.

So today nothing follows a person from one browser to the next except the home layout, and nothing can be set by an administrator.

---

## 2. Which settings can be shared, and which must stay on the device

The split below is a proposal for a new generated field, `portability`, in `tools/gen-preferences.ts`.

**Never centralise: device-only (47 keys).** They describe the screen, the network, the decoder or the input of one device, or they are about trust in that device:
- device trust: `signInAuto`;
- screen and input: `webInterfaceScale`, `globalContentScale`, `dpadSeekMode`, `oneClickPause`, `searchShowVoiceButton`, `seekBarSteps`;
- network: `maxBitrate`, `maxResolution` (the server-enforced equivalent is the policy's `RemoteClientBitrateLimit`, which a preset may set);
- decoder and capability overrides: `ac3Supported`, `downMixStereo`, `decodeAv1`, `directPlayPgs`, `assSubtitleMode`, `hdr10Override`, `hdr10PlusOverride`, `doviProfile5/7/8Override`, `preferAc3ForSurround`, `webDecodeAudioInBrowser`;
- HDR display: `subSeparateHdr` and the 13 `hdrSub*` keys;
- the screensaver (9 keys): a TV in the living room and a phone want different things;
- diagnostics: `playbackDebugInfo`, `debugLogging`, `experimentalEnable`.

Also never on the server: the profile PIN and "require login" (a lock on this device), access tokens, the device id, Seerr API keys and passwords, the player volume, scroll and focus memory.

**Portable (63 keys).** They describe the person: `userInterfaceLanguage`, `themeColors`, the SDR subtitle style (13 `sub*` keys), the skip and Next Up settings (`skipForward`, `skipBack`, `skipBackOnResume`, `skipIntros` ... `skipRecaps`, `showNextUpTiming`, `autoPlayNextUp`, `autoPlayNextDelay`, `passOutProtection`), interface choices (`showClock`, `backdropStyle`, `showLogos`, `displayToggles`, `playThemeMusic`, `rememberSelectedTab`, `manageMedia`, `webPlayerDimVideo`, `controllerTimeout`, `cinemaMode`), home (`homePageItems`, `rewatchNextUp`, `maxDaysNextUp`, `homeClickToPlay`), Live TV, music, search, slideshow and calendar options, and the three profile overrides `preferredAudioLang`, `preferredSubtitleLang`, `subtitleMode`.

Making the 63 portable keys follow the person is a **deviation** from the TV app (where they belong to the device). It is what the owner asked for, and the user can still pin any of them to one device (3.2, layer 5).

**Jellyfin-native settings** (1.1) are a third group. They are not Wholphin preferences at all, but a preset should be able to set them, because then the TV app, jellyfin-web and the official Android TV app follow too: audio and subtitle language, subtitle mode, next-episode auto-play, "remember my track choices", library order and exclusions. A preset may also write the `usersettings`/`emby` document (skip lengths, home sections) for the other apps, and the user's policy for anything that must be enforced (ratings, tags, schedules, bitrate limit, preference lock).

---

## 3. Recommended design

### 3.1 The layers

From lowest to highest priority. A higher layer wins for any key it sets.

| # | Layer | Who sets it | Stored where | Applies to |
|---|---|---|---|---|
| 1 | Built-in defaults | the code (generated) | `preferences.gen.ts` | everyone |
| 2 | Server defaults (+ seasonal overlay, 6.x) | administrator | the catalog (3.3) | every user of this server |
| 3 | Presets, an ordered list per user ("Hebrew viewers", then "Kids") | administrator | catalog for the definitions; the user's own "managed" document for which presets they have and a resolved copy | the users given them |
| 4 | My settings | the user | the user's own "mine" document on the server | that user on every device |
| 5 | This device | the user | localStorage | that user (portable keys) or everyone (device-only keys) on this browser |

Rules:
- **A choice the user made stays theirs.** A key in layer 4 means "I chose this", even when it equals today's default. A later change to a server default or preset does not move them. "Reset to server default" removes the key. (Today `persist()` drops values equal to the built-in default; layer 4 must stop doing that, because "explicitly chosen" and "never touched" now differ.)
- **Locks.** A preset may lock keys. A locked key ignores layers 4 and 5, and its row in Settings shows the value disabled with "Set by your administrator". This is advisory: a determined user can rewrite their own documents (1.2). Anything that must hold, such as ratings and access, goes in the Jellyfin policy, which the server enforces. Jellyfin's own preference lock (`EnableUserPreferenceAccess` off) is the enforced lock for the native language settings.
- **Device-only keys** exist only in layer 5, with the built-in default below them. A preset can still carry "suggested device defaults" for them (6.15), applied once on a device that has never set them.
- **Native Jellyfin fields** have no layers on the server. A preset writes them when it is applied. After that they belong to the user (jellyfin-web may change them). Re-applying a preset shows the difference and asks before overwriting.
- **Interface language** resolves as: layer 4, presets, server default, then the browser's languages, then English. Optionally, if the owner wants, the server's `UICulture` sits just above the browser (an administrator switch, off by default, because `UICulture` was chosen for the server's texts and not for people).

### 3.2 Where each layer is stored

**Per-user layers (3 and 4): in Jellyfin, in two display-preferences documents of that user, client `Wholphin Web`.** This needs no new server software and survives a rebuilt browser:
- id `wholphin-web-mine`: layer 4, written only by the user's own devices. One `CustomPrefs` key, `wholphin-web`, holding JSON `{ v: 1, values: { themeColors: { v: "GREEN", at: <time> }, ... } }`. Each key carries the time it was chosen, so two devices merge key by key (the latest wins) instead of the last writer overwriting the whole document.
- id `wholphin-web-managed`: layer 3, written only by administrators. `{ v: 1, presets: ["hebrew", "kids"], resolved: { prefs, locks, seasonal }, catalogVersion, appliedAt }`. "Resolved" is the server defaults plus the presets, already merged, because the user cannot read the catalog (1.2).
- Two documents rather than one, so an administrator's write and the user's write can never overwrite each other (each write replaces the whole document, 1.2).
- A separate client name from the TV app's `Wholphin`, so neither app clobbers the other. The TV app does not read these keys anyway.
- localStorage keeps a cached copy of both, so the app starts instantly and works offline. It refreshes on sign-in and whenever the tab comes back into view. Jellyfin has no live message for display-preference changes.

**Layer 5**: localStorage, as today (`wholphin.prefs.app.v1` keeps the device-only keys; a portable key appears there only when the user picks "Only on this device").

**Layer 2 and the preset definitions: the "catalog".** Three ways to store it, compared in section 4. Recommended: start with **option A2** (the administrators' own display preferences, pushed to users), and add **option B** (a small data folder in our Node server) if the registration work brings one in anyway. The app talks to the catalog through one small interface, so the source can change without touching the rest.

### 3.3 The catalog

```json
{
  "version": 3,
  "updatedAt": "2026-12-08T20:00:00Z",
  "defaults": { "prefs": { "themeColors": "BLUE" }, "jellyfin": { "SubtitleMode": "Smart" } },
  "presets": [
    {
      "id": "hebrew",
      "name": "Hebrew viewers",
      "prefs": { "userInterfaceLanguage": "he", "subFontSize": 28 },
      "jellyfin": { "SubtitleLanguagePreference": "heb", "AudioLanguagePreference": "heb", "SubtitleMode": "Smart" },
      "otherApps": { "skipForwardLength": "30000" },
      "home": null,
      "policy": null,
      "locks": []
    },
    { "id": "kids", "name": "Kids", "prefs": { "manageMedia": false }, "policy": { "MaxParentalRating": 10 }, "locks": ["manageMedia"] }
  ],
  "seasonal": [{ "id": "winter-lights", "from": "12-14", "to": "12-23", "prefs": { "themeColors": "ORANGE" } }],
  "newUserPresets": ["hebrew"]
}
```

The values above are only examples. Which subtitle mode suits Hebrew viewers is an open question (section 9): `Smart` shows subtitles when the audio is not in the preferred audio language, which needs the audio preference set, and both the server's selection and our `streamChoice.ts` should be checked on real files first.

### 3.4 Applying a preset ("push")

Done by the administrator's browser, as one queued job per user:
1. Read the user's fresh configuration, apply the preset's `jellyfin` fields, write it back (`POST /Users/Configuration?userId=`).
2. If the preset has `policy`: through the existing policy queue (`configQueue.ts`), changed fields only.
3. Write `wholphin-web-managed` with the preset list and the resolved values.
4. Optional parts: the home layout into the TV app's `default`/`Wholphin` document (`home_settings`), and `otherApps` keys into `usersettings`/`emby`.
5. Show what changed, user by user, before saving. The same view lists "users without settings" (accounts created elsewhere).

When the catalog changes, the panel offers "Update N users". It rewrites only the managed documents (step 3), never layer 4, and touches native fields only with an explicit tick.

### 3.5 New users and the registration flow

- **"Add a user" in the admin panel** (`src/features/admin/users/AddUserDialog.tsx`) gets a preset picker, defaulting to `newUserPresets`. Creating the user runs 3.4 right away, so the person's first sign-in already looks right.
- **Registration with approval** (being planned): approval is an administrator action in our panel, so it runs the same steps. The approval card shows a preset picker. If the sign-up form asks one question ("Language for the app and subtitles: עברית / English"), the matching preset is preselected. Whatever storage the registration requests use is the natural home for option B.
- **Accounts created elsewhere** (jellyfin-web dashboard, jfa-go): with option A2 they get the built-in defaults plus the first-run welcome (6.5) until an administrator applies a preset; the panel lists them. With option B they read the server defaults themselves on first sign-in.

### 3.6 "Preview as user"

Two levels, both without signing in as the person and without their password.

**1. Effective settings (cheap).** A table on the admin user page: every portable key, its value for that user, and where it comes from (built-in, server, preset name, "their own choice"). It notes that their devices may add device-only choices the server cannot see. It reads their configuration (`GET /Users/{id}`) and their two documents (allowed for administrators, 1.2).

**2. The app as they see it (read-only).** "Open as <name>" opens a new tab running the normal app in a preview session:
- The session holds the administrator's token but the **target's** user id and user object. Jellyfin lets an administrator pass another `userId` to reads (`RequestHelpers.GetUserId`), and the item queries then run as that user: `GET /UserViews`, `/Items`, `/UserItems/Resume` and `/Shows/NextUp` build their query from the resolved user (`ItemsController.cs`). So the libraries, home rows and rating limits are theirs. Whether every rating and tag filter really applies through this path should be confirmed live on the test server before building.
- The preferences are composed from their layers 1 to 4. Device-only keys use built-in defaults, and a banner says so.
- **Strictly read-only.** The preview's API client refuses every request that is not a GET, and the interface hides or disables Play, Mark watched, Favorite, Delete, Settings changes and Discover. No playback, so no session reports in their name and no transcodes.
- **Their watch history stays private unless asked for.** Continue Watching and Next Up show as placeholders, with a switch "Show their watch history" on the banner. An administrator could already read this through the API, but the preview should not show it in passing.
- Known side effect: reading a display-preferences document that does not exist creates an empty one (1.2).
- Every app read must pass the user id explicitly, never rely on "the token's user" (`/Users/Me`, `getItem` without `userId`). Before building, a short audit lists the calls that do not (`src/features/home/data/rowFetchers.ts:386` is one example).
- A new tab, not a frame inside the panel: the app's Content-Security-Policy has `frame-src 'none'` (`server/security.ts`). Changing that is possible but not needed.

**3. Preview a preset (no user).** The same tab, with the preset's resolved values and the administrator's own library content, for trying a preset before giving it to anyone. A "phone width" button narrows the page to check the phone layout.

### 3.7 Conflicts

| Situation | Rule |
|---|---|
| The same key changed on two devices | per-key time; the later choice wins on the next sync |
| The administrator changes a default the user also chose | the user's choice stays (layer 4 above layer 2) |
| A key is locked by a preset | the lock wins; the user's stored choice is kept but ignored, and comes back if the lock is lifted |
| Two presets set the same key | the later preset in the user's list wins; the editor warns about overlaps |
| A native Jellyfin field was changed in jellyfin-web after a preset set it | the field belongs to the user; re-applying the preset shows the difference and asks |
| The catalog cannot be read (option B down, or a deleted administrator in A2) | users keep the resolved copy in their managed document; nothing breaks |
| Two administrators edit the catalog (A2) | each saves to their own document with `updatedAt`; the panel reads all administrators' copies and uses the newest |

### 3.8 Migrating today's localStorage

Once per user per browser, on the first sign-in after the feature ships:
1. The 12 per-user keys already belong to that user: upload them to layer 4, unless the server copy is newer.
2. The portable keys in the browser document (`wholphin.prefs.app.v1`) were chosen on this browser by someone, possibly another person in the family. If the user's server copy is empty, upload the ones that differ from the built-in default (only those are stored today) and show one notice: "Your settings on this browser now follow your account. Undo." If the server copy already has values, keep the server's and offer "Use this browser's settings instead".
3. The portable keys then leave the browser document. The device-only keys stay where they are.
4. A per-user marker (`wholphin.prefs.migrated.v1.<server>:<user>`) stops it running twice.

Later (not in the first round): drawer pins, library views, remembered tabs and the calendar's filters can move the same way.

### 3.9 Privacy

- Display preferences and the user configuration live in the Jellyfin database. Any administrator of that server can read them, as they already can today. Only low-sensitivity values go there: no PIN, tokens, device ids, Seerr keys or passwords, and no viewing history beyond what the TV app already stores (`removeNextUp`).
- The catalog holds no personal data: preset definitions only. Which user has which preset sits in that user's managed document, not in a list that other users could ever read.
- Anything reachable without signing in (option D, branding; site defaults in `/config.json`) carries only server-wide, non-personal values.
- Transparency: each Settings row shows where its value comes from ("From your administrator", "From preset: Hebrew viewers"), and Settings > About lists the presets a user has. People should not find their settings quietly managed.
- The preview hides watch history by default and cannot act as the user (3.6).

---

## 4. Options compared: where the server-wide catalog lives

The per-user documents (3.2) are the same in every option. The only question is where layer 2 and the preset definitions are kept, given that users cannot read each other's documents.

| | A1: hidden template user | A2: administrators' own documents (recommended start) | B: data folder in our Node server | C: Jellyfin server plugin | D: hidden in branding CSS |
|---|---|---|---|---|---|
| How | a hidden, disabled Jellyfin account whose display preferences hold the catalog; administrators read and write it | the catalog in each administrator's own `Wholphin Web` document; newest wins | `server/` gets a JSON file outside the release folders and `GET`/`PUT /wh-api/catalog`; it checks the caller's Jellyfin token with `GET /Users/Me` and requires an administrator to write | a C# plugin (our own, or a contribution to upstream's `jellyfin-plugin-wholphin`) exposing the catalog to every signed-in user | a JSON comment inside `CustomCss`, readable without signing in |
| Users get defaults by | push (3.4) | push (3.4) | pull at sign-in (plus push for native fields) | pull | pull |
| Accounts created elsewhere | not until an administrator applies | same | automatic | automatic | automatic |
| New moving parts | one extra account on the real server | none | persistent state in our server; backups; token check | a .NET project, packaging, a plugin repository, installing into the live Jellyfin, a rebuild for each Jellyfin major version | none, but fragile |
| Works without Docker | yes | yes | yes (data folder beside `dev/native/`, a volume in the Docker setup) | yes (runs inside Jellyfin) | yes |
| Login page language before sign-in | no | no | yes (a public subset) | yes, if exposed | yes |
| Risks | shows up in user counts and other tools; must stay disabled | lost if the only administrator is deleted (users keep their copies) | a new write endpoint to secure; a deployment without our server falls back to A2 | heavy upkeep; touches the live server | jellyfin-web injects that CSS; an edit in the dashboard deletes it; public |
| Effort | about A2 + 0.5 day | baseline | + 2 to 3 agent-days | + 5 to 8 agent-days | + 0.5 day |

**Recommendation.** A2 first: it needs nothing on any server, works on today's Windows-native host, and covers the owner's main need (new accounts are created by the administrator in our panel or at registration approval). Add B when the registration work gives the Node server a data folder anyway, or when accounts made in other tools become common. Keep C as the long-term option only if upstream's plugin grows a "default preferences" feature we could share with the TV app.

Pre-login defaults (the login page in Hebrew) are separate and cheap. Two keys in the server's `server.env`, `DEFAULT_LANGUAGE` and `DEFAULT_THEME`, returned by the existing public `/config.json`. No storage needed; editing the file and restarting is enough for something that rarely changes.

---

## 5. How the admin panel edits it

A new admin subject, "Defaults and presets" (or a tab of Users):

- **Server defaults**: the portable keys grouped like the Settings topics, using the same row components as Settings in an "editing for: everyone" mode, plus a short "Jellyfin settings" group (audio and subtitle language, subtitle mode, auto-play next episode, remember track choices). Each row shows the built-in value and a "Back to built-in" action.
- **Presets**: a list (name, users who have it, last change); the editor is the same as above plus "Lock" toggles, an optional policy section (rating limit, blocked tags, schedule, bitrate limit, preference lock) reusing the user page's existing fields, and an optional home layout using the existing "Customize home page" editor in an "editing for" mode.
- **Seasonal overlays**: a name, a date window (repeating each year) and a few keys.
- **Users page**: a "Presets" line per user with a picker, "Apply" with the difference shown first, "Effective settings", and "Open as this user".
- **Bulk**: select users, then "Apply preset" or "Update to the latest catalog".
- **New users**: the "Default presets for new accounts" picker, used by Add user and by registration approval.
- **History** (later, 6.17): the last changes to the catalog, each with "Undo".

---

## 6. Beyond the first need, ranked

Value: H high, M medium, L low. Effort in agent-days, counted on top of the core where it depends on it.

| Rank | Idea | Value | Effort | Notes |
|---|---|---|---|---|
| 1 | Settings follow the person across devices (layer 4 on the server) | H | 3 | Useful with no administrator involved; the base of everything else |
| 2 | Source labels on every row and "Reset to server default" (row and page) | H | 1 | Makes layers understandable; the reset falls out of layer 4 |
| 3 | Presets at account creation and at registration approval | H | 0.5 to 1 | The owner's main ask, once the catalog exists |
| 4 | Server defaults and presets editor | H | 3 | Core of the admin side |
| 5 | First-run welcome: language, subtitle language and mode, theme, with a live subtitle sample; writes the native fields and layer 4 | H | 1.5 | Serves accounts made anywhere; most useful for Hebrew speakers; skippable |
| 6 | Presets write the native Jellyfin settings (and optionally jellyfin-web/Android TV's skip lengths and home sections), so all of a person's apps agree | H | 0.5 | Small once 3.4 exists |
| 7 | Preview as user (read-only app) | H for the owner | 3.5 | Section 3.6 |
| 8 | Effective settings table per user | M-H | 1 | Also the first step of 7 |
| 9 | "Kids" bundle: policy (ratings, unrated items, schedule, preference lock) plus app niceties (no media management, no Discover, simpler home) | M-H | 1 to 1.5 | Enforcement comes from the policy, never from app settings |
| 10 | Home layout pushed per preset or to everyone, including "reset my home to the server layout" | M-H | 1 to 1.5 | Upstream's plugin offers the same for the TV app; note that a device whose home source is "local" keeps its own layout until reset |
| 11 | Login page in the household language (`/config.json` keys) and the server's `LoginDisclaimer` shown under the sign-in form | M | 0.5 | Cheap, visible |
| 12 | Export and import of settings (a JSON file), and "copy settings from user" in the panel | M | 0.5 to 1 | Copying from a user is the jfa-go/Emby model, and falls out of 3.4 |
| 13 | Locks (administrator-fixed keys) | M | 0.5 to 1 | Advisory only (3.1) |
| 14 | Seasonal and event overlays (holiday theme, a "Holiday films" home row during a date window) | L-M | 0.5 to 1 | Evaluated by date on the user's device, so no scheduler is needed |
| 15 | Device-class suggestions (phone, TV, desktop) for device-only keys, applied once on a new device | M | 1 to 1.5 | For example a lower bitrate on phones, a larger interface on TVs |
| 16 | Accessibility preset (larger interface and subtitles, the black theme, less motion) | M | 0.5 | A preset like any other once 4 exists |
| 17 | Catalog history with undo | L-M | 0.5 to 1 | Useful with two administrators |
| 18 | Option B: Node server data folder, so defaults reach accounts created anywhere | M | 2 to 3 | Natural if registration needs storage anyway |
| 19 | Align Seerr's per-user display language with the preset | L | 0.5 to 1 | Unverified that Seerr's API allows it for other users with our access; check first |
| 20 | Option C: server plugin, or a contribution to upstream's plugin | L now | 5 to 8 | Only if shared with the TV app |

Out of reach: per-user metadata language (titles and overviews in Hebrew for some users and English for others). Jellyfin has no such setting (1.1). Hebrew titles need the library's metadata language, which affects everyone.

---

## 7. Work split and estimate

An agent-day is one agent's focused day, including its own tests, a look at the rendered screens and its report; the lead's review is not counted. Ranges reflect the unknowns listed in section 9.

### App settings (`src/stores/`, `src/features/settings/`, `tools/gen-preferences.ts`)

| Item | Days |
|---|---|
| `portability` field in the generator and its tests (section 2) | 0.5 |
| Layered store: layers 1 to 5, source of each value, locks, "explicit choice" semantics, the catalog interface | 1.5 |
| Sync of layers 3 and 4 with the two display-preferences documents: cache, per-key merge, refresh on focus, offline and 403 handling | 1.5 |
| Migration from localStorage (3.8) with tests | 0.5 |
| Settings interface: source labels, "Reset to server default", "Only on this device", locked rows; English and Hebrew strings | 1.5 |
| First-run welcome (design pass included, phone and desktop) | 1.5 |
| **Subtotal** | **7** |

### Admin panel (`src/features/admin/`)

| Item | Days |
|---|---|
| Catalog storage A2 (several administrators, newest wins), data model, validation | 1 |
| Defaults and presets editor (reuses the Settings rows in an "editing for" mode; native fields; optional policy part) | 3 |
| Apply engine: native configuration, managed document, policy, optional home layout; difference view; bulk; users without settings; "update N users" | 2 |
| Preset picker in Add user and in registration approval | 0.5 |
| Effective settings on the user page | 1 |
| **Subtotal** | **7.5** |

### Preview as user (app session plus admin entry)

| Item | Days |
|---|---|
| Preview session (administrator token, target id and user object, GET-only client, banner, exit) and preferences composed from the target's layers | 1.5 |
| Audit of reads that rely on the token's user; watch-history placeholders; disabled actions | 1 |
| Preset preview, entry points, end-to-end test on the throwaway server | 1 |
| **Subtotal** | **3.5** |

### Server (`server/`, `tools/windows/`), optional

| Item | Days |
|---|---|
| `DEFAULT_LANGUAGE` / `DEFAULT_THEME` in `/config.json` for the login page | 0.5 |
| Option B: data folder outside the release folders, catalog endpoints, Jellyfin token and administrator check, size cap, Windows-native and Docker paths, tests | 2.5 |
| **Subtotal** | **3** |

### Totals

| Package | Agent-days |
|---|---|
| Core: app settings + admin panel + preview (A2 storage) | 18, plus about 3 for end-to-end tests, Hebrew review and fixes: **about 21 (range 17 to 24)** |
| Smallest useful version (the owner's first need only): layers 1, 3, 4 for the portable keys and the native fields, a presets editor without locks or seasons, the picker at Add user and approval, no preview, no welcome | **about 6 to 7** |
| Server options (B and the login page keys) | 3 |
| Follow-on ideas 9 to 17 | about 6 to 9 more |

Suggested order: phase 1 (settings follow the person, source labels, reset, migration, welcome: about 7), phase 2 (catalog, presets, apply, Add user and approval: about 7.5), phase 3 (preview: about 3.5), then the ideas the owner picks. Phases 1 and 2 can overlap once the layer interface from phase 1's first day is fixed: one agent on the app side, one on the admin side, so about two weeks of calendar time with two agents.

---

## 8. What this does not change

- Upstream behaviour for device-only settings, codec handling and the TV app's own documents (`default`/`Wholphin`) stays as it is.
- Nothing on the live Jellyfin changes until an administrator applies a preset. The A2 start creates no accounts, installs nothing and changes no server setting.
- Without a catalog, the app behaves as now, except that portable settings follow the person.

---

## 9. Open questions for the owner

1. Should the 63 portable settings (theme, subtitle look, skip lengths, home options...) follow each person to every device? This differs from the TV app, where they stay per device. Recommended: yes, with "Only on this device" available per setting.
2. When you change a server default, should people who chose that setting themselves keep their choice? Recommended: yes.
3. Where should the catalog live: A2 (nothing new anywhere, recommended to start), B (our server keeps a small file; automatic for accounts made elsewhere), or C (a Jellyfin plugin)? This depends partly on how tonight's registration plan stores its requests.
4. Should presets also write Jellyfin's own settings (audio and subtitle language, subtitle mode, auto-play), so the TV app and jellyfin-web follow? Recommended: yes. Note that this changes what those apps do.
5. What exactly goes in "Hebrew viewers": interface Hebrew; subtitles Hebrew; mode `Smart` or `Always`; audio Hebrew (dubs first) or the original; a larger subtitle size? Should there be separate adult and children versions?
6. Locks: wanted at all, or only for children's accounts? They can only be advisory, except Jellyfin's own preference lock for the language settings.
7. Preview: show the person's watch history by default, or hide it until you switch it on? Recommended: hidden.
8. Should people see that an administrator set some of their settings? Recommended: yes, a label on each such row.
9. Should the server's display language (`UICulture`) be the default interface language for people who have not chosen one?
10. Seasonal themes and home rows: interesting, or not needed?
11. How many administrators are there, or will there be? (It matters for A2.)
12. Defaults per kind of device (phone, TV, computer): wanted?

### The owner's answers (2026-12-08)

Nothing is built yet; these answers shape the build when it starts.

1. **Yes:** settings follow the person to every device, with "Only on this device" per setting.
2. **Both ways.** When the owner changes a default, the owner chooses for that change whether it reaches only the people who never chose the setting, or everyone. The owner must also be able to change **one person's settings directly**, because people often have problems with their account.
3. **Where the catalog lives:** B, our server's data folder (the lead's call). Sign-up already gives our server that store, and B also reaches accounts made elsewhere. The owner may change this.
4. **Yes:** presets also write Jellyfin's own per-person settings, so all of a person's apps agree.
5. **"Hebrew viewers":** Hebrew interface, Hebrew subtitles **Always**, the **original sound** first. No separate Kids version.
6. **Locks:** not needed for now (the lead's reading: no Kids set was wanted).
7. **Preview as this person:** watch history may show. The owner already sees it in the admin panel.
8. **The label is an icon** on each row the administrator set. Hovering shows "Set by the administrator" (our own tooltip).
9. **Interface language before a choice:** the device's language, as now.
10. **Seasonal extras:** interesting, later.
11. **Administrators:** only the owner.
12. **Defaults per kind of device:** not now.
- **No "Kids" set.**

---

## 10. Sources

Jellyfin server, tag `v10.11.0` (read through the public repository):
- `Jellyfin.Api/Controllers/UserController.cs`: `UpdateUserConfiguration` (`POST /Users/Configuration`, obsolete `POST /Users/{userId}/Configuration`), `CreateUserByName`, `UpdateUser`. https://github.com/jellyfin/jellyfin/blob/v10.11.0/Jellyfin.Api/Controllers/UserController.cs
- `Jellyfin.Api/Helpers/RequestHelpers.cs`: `GetUserId`, `AssertCanUpdateUser`. https://github.com/jellyfin/jellyfin/blob/v10.11.0/Jellyfin.Api/Helpers/RequestHelpers.cs
- `Jellyfin.Api/Controllers/DisplayPreferencesController.cs`: id hashing, reserved keys, storage per user, item and client. https://github.com/jellyfin/jellyfin/blob/v10.11.0/Jellyfin.Api/Controllers/DisplayPreferencesController.cs
- `Jellyfin.Server.Implementations/Users/DisplayPreferencesManager.cs`: create on read, replace on write. https://github.com/jellyfin/jellyfin/blob/v10.11.0/Jellyfin.Server.Implementations/Users/DisplayPreferencesManager.cs
- `Jellyfin.Server.Implementations/Users/UserManager.cs`: `CreateUserAsync`, `UpdateConfigurationAsync`, `InitializeAsync`. https://github.com/jellyfin/jellyfin/blob/v10.11.0/Jellyfin.Server.Implementations/Users/UserManager.cs
- `src/Jellyfin.Database/Jellyfin.Database.Implementations/Entities/User.cs`: new-user defaults. https://github.com/jellyfin/jellyfin/blob/v10.11.0/src/Jellyfin.Database/Jellyfin.Database.Implementations/Entities/User.cs
- `Emby.Server.Implementations/Localization/LocalizationManager.cs`: use of `UICulture`. https://github.com/jellyfin/jellyfin/blob/v10.11.0/Emby.Server.Implementations/Localization/LocalizationManager.cs
- `Jellyfin.Api/Controllers/ItemsController.cs`: `GetItems` and `GetResumeItems` resolve the requested user. https://github.com/jellyfin/jellyfin/blob/v10.11.0/Jellyfin.Api/Controllers/ItemsController.cs

Other clients and tools:
- jellyfin-web `src/scripts/settings/userSettings.js` (tag `v10.11.0`): which settings are stored on the server. https://github.com/jellyfin/jellyfin-web/blob/v10.11.0/src/scripts/settings/userSettings.js
- jellyfin-androidtv `UserSettingPreferences.kt` (main branch): the shared `usersettings`/`emby` document. https://github.com/jellyfin/jellyfin-androidtv/blob/master/app/src/main/java/org/jellyfin/androidtv/preference/UserSettingPreferences.kt
- Wholphin upstream: `reference/wholphin/.../services/ServerPluginApi.kt` and spec 07 section 5; the plugin: https://github.com/damontecres/jellyfin-plugin-wholphin
- Jellyfin forum, "Setting new user defaults" (2023): https://forum.jellyfin.org/t-setting-new-user-defaults
- Jellyfin forum, defaults for audio and subtitles per user (2025): https://forum.jellyfin.org/t-jf-ignores-default-audio-and-subtitle-settings
- jfa-go: https://github.com/hrfee/jfa-go ; its predecessor's setup notes: https://github.com/hrfee/jellyfin-accounts/wiki/Setup
- Emby community, "Extend copy settings from user": https://emby.media/community/topic/140129-extend-%E2%80%9Ccopy-settings-from-user%E2%80%9D
- Plex parental controls (restriction profiles): https://support.plex.tv/articles/parental-controls/

In this repository:
- The OpenAPI document of the throwaway test server (Jellyfin 10.11.11): routes, request bodies and policy names quoted in section 1; `docs/spec/admin/api-inventory.md` (permission caveats verified against `release-10.11.z`).
- `src/stores/preferences.ts`, `src/stores/preferences.gen.ts`, `tools/gen-preferences.ts`, `src/features/common/displayPreferences.ts`, `src/features/home/model/homeSettings.ts`, `src/features/admin/api/users.ts`, `server/app.ts`, `server/security.ts`; specs 06 and 07.

### Checked, and not checked

- Checked from source and the API document: every permission rule, route and default in section 1.
- Not checked live (to do on the throwaway server before building): that an administrator's `userId` reads really apply the target's rating and tag limits in every query the app uses; whether an open app receives any live message when an administrator changes that user's configuration (the web app does not listen for one today); the database column size for `CustomPrefs` values; how `Smart` subtitle mode behaves with Hebrew audio and subtitle preferences on real files.
