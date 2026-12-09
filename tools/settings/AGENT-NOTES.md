<!-- The settings developer's own notes: default settings for everyone, settings that follow the person, and an administrator changing one person's settings; read first so the next session does not start cold. -->

# Settings developer: notes

Plan and answers: `docs/spec/settings/default-settings-research.md` (section 9). One-page build plan: the shared notes folder, `settings-plan-2026-12-09.md`.

## Model (built 2026-12-09)

- Portable vs device-only: `PREFERENCE_PORTABILITY` in `preferences.gen.ts`, from `DEVICE_ONLY_KEYS` in `tools/gen-preferences.ts` (47 device, 63 portable; the generator test counts them).
- Layers of a portable key, newest-wins: the person's own choice (`wholphin-web-mine`), a value the administrator set for them (`wholphin-web-managed`), a server default marked "everyone". Else a plain server default, else built-in. "Only on this device" beats all on that device. Pure rules: `src/api/settingsCatalog/layers.ts` (+ tests).
- Jellyfin display preferences, client `Wholphin Web`, one `CustomPrefs` key `wholphin-web` holding JSON. A write replaces the whole document: always read-change-write under the lock in `displayDocs.ts`.
- Browser storage: `wholphin.prefs.app.v1` device-only keys (and portable ones only while signed out); `wholphin.prefs.local.v1.<server:user>` portable keys pinned to this device; `wholphin.prefs.cache.v1.<server:user>` the last copies + pending changes; `wholphin.prefs.migrated.v1.<server:user>` once-only migration marker. The old `wholphin.prefs.user.v1.<server:user>` is moved and removed.
- Migration dates moved values `MIGRATED_AT` (1000 ms): anything in the account, set by the admin or given to everyone wins over them. First sync (`settleMigrated`): a key the account lacks goes up; a key it has is never overwritten (equal times keep what is there); a different value stays on this device as "only on this device". Nothing on screen changes at the switch-over (test: prefsSync.test.ts "first sync on an old browser").
- E2E: `localStorage['wholphin.prefs.sync']='off'` stops the sync (set by e2e/auth.setup.ts); e2e/global-setup.ts empties our docs of the e2e accounts at the start of each run (throwaway only).
- Sync: `src/stores/prefsSync.ts`, on sign-in and on return to the tab (30 s min), saves 800 ms after a change, retries every 30 s, saves at once when the tab is hidden.
- Settings rows: `PrefRowFrame` (mark + menu) → `PrefRowContext` → `ClickPreference` / `SliderPreference` show the mark and open the menu on right-click / long-press. Mark + own tooltip: `PrefMark`.

## Server (built 2026-12-09)

- `server/settings/` (routes + catalog + tests). `SETTINGS_DEFAULTS_ENABLED` (off unless set; needs absolute DATA_DIR) → `DATA_DIR/settings.json`, `/config.json` says `settingsDefaults: true`. A new catalog starts with the "Hebrew viewers" preset (`src/api/settingsCatalog/presets.ts`).
- GET `/wh-api/settings/defaults`: any signed-in user (qcPopup/userCheck.ts). `/admin/*`: adminCheck.ts. PUT/DELETE `/admin/defaults/:key` (`{ value, everyone }`), PUT/DELETE `/admin/presets/:id` (`{ name, prefs, jellyfin }`).

## Admin (built 2026-12-09)

- `src/features/admin/settingsDefaults/`: `/admin/users/settings` (DefaultsPage) and `/admin/users/:userId/settings` (PersonSettingsPage, `?apply=<preset>` opens the apply dialog). One person's page works without the server catalog (falls back to the built-in Hebrew preset, no defaults).
- Writes go straight to Jellyfin with the admin's token: the person's `wholphin-web-managed` doc (by `admin` or `preset:<id>`), their `wholphin-web-mine` doc only for "Clear their choice" / reset, and `POST /Users/Configuration?userId=` from a fresh GET.
- Mount points asked of the admin developer: `<DefaultSettingsLink />` on UsersPage, `<PersonSettingsPanel userId />` on UserPage.
- Strings: `src/i18n/extra/admin/{en,he}/settingsDefaults.json` (`web_admin_settings_*`); app side `web_pref_*` in `src/i18n/extra/{en,he}.json`.

## Testing

- Browser check: Vite dev with a scratch config proxying `/wh-api` and `/config.json` to `node server/index.ts` (PORT 5642, JELLYFIN_URL 8098, SETTINGS_DEFAULTS_ENABLED=1, DATA_DIR + empty DIST_DIR under `shots/out/settings/`); dev login `/dev/login?server=test-admin[&admin=1]`. Script and shots in `shots/out/settings/`. Clean up: restore the test user's 7 Jellyfin fields, drop our key from both docs, log out tokens.

## Switch (lead, 2026-12-09)

- `SETTINGS_SYNC_ENABLED` (off by default; SERVER_KEYS; /config.json `settingsSync`). Off: `syncEnabled()` false → the store runs the pre-sync `legacy*` code (app doc per browser, `user` scope per `server:user`), no migration, prefsSync idle, PrefRowFrame renders the row as is (no marks/menu), the admin person page shows only the Jellyfin panel + SyncOffNotice (and does not read the person's docs). Tests: src/stores/preferencesOff.test.tsx; the sync tests set `setAppConfig({ settingsSync: true })`.
- The Vite dev server and e2e have it off (public/config.json is `{}`).
- Reset preferences dialog: `web_reset_preferences_body` (HEAD's text) when off, `web_reset_preferences_body_synced` when on.

## State (2026-12-09, ~03:00)

- Built to the designer's ST-* boards; security READY for go-live; full report sent to the lead (shared notes: settings-report-2026-12-09.md). Uncommitted.
- Open: the one-time "settings now follow your account" notice (designed, not built); preset editor and head counts (left out).
- The row's "more" button is pointer/touch only (tabIndex -1, no data-focusable): the e2e keyboard walk across the first screen's two columns breaks otherwise.
- Admin pages checked in Hebrew and at 360 px (shots/out/settings/shots3, shots4); fixed: apply dialog stacks on narrow widths, languages named in the panel's language (useLanguageName.ts), names/values isolated in sentences (`isolate`), wrapping "Who gets…?" buttons, presets card sticky only when wide.
- Lead's decisions (2026-12-09): no one-time notice for now (design kept), no preset editor or head counts for now. The lead commits settings last; don't touch shared files (routes, nav, string files, server/app.ts) unless asked.
- Known, not mine: a tapped admin chip's tooltip (admin kit TipLayer) stays while scrolling on touch.

## Gotchas

- Python on Windows can write CRLF in text mode: use `newline=''` or the Edit tool.
- `npm run test` has other sessions' failures in flight (Quick Connect texts 2026-12-09): check `git status` before blaming yourself.
- Clock skew: a person's choice is stamped by their device's clock, a server default by our server's. A device whose clock runs behind can lose to a default set "now". Accepted.
