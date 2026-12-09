<!-- Research and plan for open self-registration with owner approval: Jellyfin and Wizarr facts from source, options compared, the recommended design with presets and shared server storage, its API, its security model, the split of work and the owner's open questions. -->

# Self-registration with approval: research and plan

Status: research and plan only (2026-12-08). No feature code exists yet. Nothing on a live service was changed or created while writing this: Jellyfin facts come from its source code, Wizarr facts from its source code and from the public API description of a running instance, read without signing in.

Revision 2 (same day) fits the plan to the default-settings study ([../settings/default-settings-research.md](../settings/default-settings-research.md): presets applied at approval, one shared data folder and administrator check in our server) and to the admin panel developer's API needs (a recoverable approval with a lease, list fields, error codes, idempotent decisions, versioned settings, a mock client).

The short version for the owner is in [registration-for-owner.md](registration-for-owner.md).

## 1. Summary

- **Jellyfin has no self-registration.** Creating a user needs an administrator (`POST /Users/New` is `RequiresElevation`). The only things an anonymous caller can write are sign-in, Quick Connect, forgot-password and ping (section 3.1).
- **Wizarr does invitations, not open sign-up with approval.** Its released versions create the account the moment an invite link is used; a reusable ("unlimited") invite is open sign-up with no approval. An approval queue exists only as an unmerged third-party pull request (section 4).
- **Recommendation: build a small approval queue in our own server (`server/`), and create the Jellyfin account only when the owner approves, from the admin panel, with the owner's own sign-in.** The person asks for an account (name, language, optional email, a note saying who they are). The owner approves in the admin panel, picks the libraries and a settings preset ("Hebrew viewers" is preselected for a Hebrew request). The person then opens their personal link, chooses a password, and is signed in. From then on it is an ordinary Jellyfin account that works in every Jellyfin app.
- **Why this shape:** our internet-facing server never holds a Jellyfin administrator key (Jellyfin API keys cannot be limited: every key acts as a full administrator, section 3.5). Anonymous traffic never reaches Jellyfin, so spam can only fill a capped waiting list, never create accounts. Our server never sees anyone's real password: it goes from the person's browser straight to Jellyfin, as sign-in does today.
- **Shared with the default-settings work:** one data folder (`DATA_DIR`), one small JSON-file store module, one route prefix (`/wh-api/`) and one administrator check. The preset catalog can move into the same folder (the study's option B) for about one extra day instead of two to three.
- **Cost:** about 12 agent-days, 4 to 5 days on the calendar with the backend, the admin panel and the designer working side by side (section 8).

## 2. How sign-in works today

- The browser talks to Jellyfin directly. `src/api/session.ts` sends `POST /Users/AuthenticateByName` (or Quick Connect) to the Jellyfin address from `/config.json`; Jellyfin answers with an access token, which the app keeps in the browser's storage and sends with every request.
- Our Hono server (`server/`) serves the app, `/config.json`, the security headers and the Seerr proxy. It has no sessions, no database, no Jellyfin credential and no part in sign-in.
- Accounts are made by an administrator: in Jellyfin's dashboard, in our admin panel (`src/features/admin/users/AddUserDialog.tsx`, which creates the user and then posts a policy with the chosen libraries), or through Wizarr invitations.

## 3. Jellyfin 10.11: facts from the source

Read from the `v10.11.11` tag of `github.com/jellyfin/jellyfin` (commit `1fbd873`), the version the project's servers run. Paths are relative to that repository.

### 3.1 No self-registration

The anonymous write operations of the 10.11 API are exactly: `POST /QuickConnect/Initiate`, `POST /System/Ping`, `POST /Users/AuthenticateByName`, `POST /Users/AuthenticateWithQuickConnect`, `POST /Users/ForgotPassword`, `POST /Users/ForgotPassword/Pin` (from the OpenAPI inventory in [../admin/api-inventory.md](../admin/api-inventory.md), which was generated from a 10.11.11 server). None creates a user. The startup wizard's `POST /Startup/User` is `FirstTimeSetupOrElevated` (`Jellyfin.Api/Controllers/StartupController.cs:19`): it works only before first-run setup is finished, then only for administrators. No controller in `Jellyfin.Api/Controllers/` is about registration.

### 3.2 Creating a user

| Fact | Source |
|---|---|
| `POST /Users/New`, policy `RequiresElevation`, body `{ Name (required), Password (optional) }`; the password is set right after creation with `ChangePassword` | `Jellyfin.Api/Controllers/UserController.cs:538-553`, `Jellyfin.Api/Models/UserDtos/CreateUserByName.cs` |
| Names must match `^(?!\s)[\w\ \-'._@+]+(?<!\s)$`: Unicode letters and digits (Hebrew included), space, `- ' . _ @ +`, no leading or trailing space; at most 255 characters; unique ignoring case (compared upper-cased) | `Jellyfin.Server.Implementations/Users/UserManager.cs:119`, `:296-317`; `src/Jellyfin.Database/.../Entities/User.cs:73` |
| **A new user gets access to all libraries.** Defaults: `EnableAllFolders` true, `IsHidden` true (not on the sign-in screen), `IsDisabled` false, `IsAdministrator` false, downloads, remote access, transcoding, Live TV access and shared device control on; content deletion, Live TV management, remote control of other users, collection, subtitle and lyric management off | `Jellyfin.Data/UserEntityExtensions.cs`, `AddDefaultPermissions` |
| Restricting libraries is a second call, `POST /Users/{id}/Policy` with the whole policy; `AuthenticationProviderId` and `PasswordResetProviderId` must be present. Disabling a user there also revokes its tokens | `UserController.cs:433-476`, `MediaBrowser.Model/Users/UserPolicy.cs:186-191` |
| Per-user playback settings (audio and subtitle language preferences, subtitle mode, auto-play next episode, remember selections) are written with `POST /Users/Configuration?userId=` (the older `POST /Users/{id}/Configuration` is kept but obsolete); the body replaces the whole configuration | `UserController.cs:488-536`, `MediaBrowser.Model/Configuration/UserConfiguration.cs`; default-settings study 1.1 |

Consequence for any design: between the create call and the policy call the account briefly has every library. Whoever creates it must not let the future owner of the account know the password before the policy is saved, and must delete the account if the policy call fails. Wizarr's join code does not do the second part (section 4).

### 3.3 Passwords

- Stored as PBKDF2 with SHA-512, 210,000 iterations, a 16-byte salt and a 64-byte output; old hashes are upgraded on the next successful sign-in (`Emby.Server.Implementations/Cryptography/CryptographyProvider.cs`, `MediaBrowser.Model/Cryptography/Constants.cs:11-21`, `DefaultAuthenticationProvider.cs`).
- Jellyfin allows users with no password: they sign in with an empty one (`DefaultAuthenticationProvider.cs`). Creating a user without a password is therefore never safe on an internet-facing server.
- Jellyfin enforces no length or strength rule.
- `POST /Users/Password?userId=` lets an administrator set a password without the current one; a user changing their own must give the current one. Either way all of that user's other tokens are revoked, the caller's own stays (`UserController.cs:268-315`).

### 3.4 Sign-in, sessions and tokens

- `AuthenticateByName` checks the password, then whether the account is disabled, then remote access, then the parental schedule (`UserManager.cs:497-662`). **The disabled check runs whether or not the password was right**: a disabled account answers "account is currently disabled" to any password, which tells anyone that the name exists. Wrong passwords increase `InvalidLoginAttemptCount`; when the user has a lockout limit, reaching it disables the account (a policy saved with `LoginAttemptsBeforeLockout` 0 means 3, -1 means no limit: `UserManager.cs:816-821`). Anyone who knows a name can therefore lock that account by typing wrong passwords.
- A successful sign-in creates one access token per user and device id: older tokens of the same user on the same device id are logged out (`Emby.Server.Implementations/Session/SessionManager.cs:1585-1680`). A token carries no expiry date in this code; it ends on sign-out, a password change, disabling, or deletion of the device. `MaxActiveSessions` limits sessions per user.
- Tokens and API keys are accepted in the `Authorization: MediaBrowser Token="…"` header and in the `ApiKey` query parameter; with "legacy authorization" on, also in `X-Emby-Token`, `X-MediaBrowser-Token` and `api_key` (`Jellyfin.Server.Implementations/Security/AuthorizationContext.cs:93-110`).
- When a request names a device or app version that differs from what Jellyfin stored for that token, Jellyfin **renames the stored device** and its app version (`AuthorizationContext.cs:152-178`). A server that checks a browser's token must therefore forward the token alone, without `Client`, `Device` or `Version` (section 6.8).

### 3.5 API keys

- Created and revoked by administrators (`GET/POST/DELETE /Auth/Keys`, `Jellyfin.Api/Controllers/ApiKeyController.cs`).
- **Every API key acts as a full administrator.** `Jellyfin.Api/Auth/CustomAuthenticationHandler.cs` gives the `Administrator` role when `IsApiKey` is true; keys have only a name, no scope. Whoever holds one can change any setting, delete users and libraries, and install plugins (which run as code inside Jellyfin's process, on the owner's PC).

### 3.6 Quick Connect

Six-digit codes, requests expire after 10 minutes (`Emby.Server.Implementations/QuickConnect/QuickConnectManager.cs:26-31`). Authorizing a code needs a signed-in user; an administrator may authorize a code for any user by passing `userId` (`QuickConnectController.cs:112-128`, `Jellyfin.Api/Helpers/RequestHelpers.cs:67-84`). It helps an existing account sign in on another device; it cannot create one.

### 3.7 Forgot password

With the default reset provider, `POST /Users/ForgotPassword` always answers "PinCode" with an expiry, whether or not the name exists (no enumeration). Only when the request counts as coming from the local network does it write an 8-hex-digit PIN, valid 30 minutes, into a file in the server's data folder, which an administrator must read and pass on. Redeeming the PIN sets the password **to the PIN itself** (`Jellyfin.Server.Implementations/Users/DefaultPasswordResetProvider.cs`, `UserController.cs:562-592`). Behind a reverse proxy, whether a request counts as local depends on Jellyfin's known-proxies setting (section 11).

### 3.8 LDAP and SSO plugins

- **LDAP Authentication** (`jellyfin/jellyfin-plugin-ldapauth`, official, MIT): signs users in against an LDAP directory and can create the Jellyfin user on first sign-in. Sign-up and approval would have to happen in the directory, which needs its own server and tools.
- **SSO Authentication** (`9p4/jellyfin-plugin-sso`, GPL-3.0): OpenID Connect and SAML; creates users on first sign-in with role-based libraries. **The repository was archived in May 2026**, and its README says it works only in the web interface and in clients that support Quick Connect.
- Either route means running an identity server (for example Authentik, which can do sign-up with approval) and changing how everyone signs in. Far too heavy for this need (section 5).

## 4. Wizarr

Read from the `v2026.12.0` source (`github.com/wizarrrr/wizarr`, MIT, maintained: last push 2026-12-07) and from the OpenAPI document a running instance publishes at `/api/swagger.json` (title "Wizarr API", version 2.2.1), fetched without signing in.

- **What it does:** invitations for Jellyfin, Plex, Emby, Audiobookshelf, Komga, Kavita, Romm and Navidrome. An admin creates an invite (libraries, expiry, how long the account lasts, downloads, Live TV, session limit, a "wizard" of setup pages); the person opens the link, chooses a username, email and password, and Wizarr creates the account at once with its own Jellyfin API key. It also lists, disables, enables, extends and deletes users, and makes password-reset links.
- **How it creates a Jellyfin user** (`app/services/media/jellyfin.py`, `join`): `POST /Users/New` with the person's password, then the library list, then a policy read-modify-write. It keeps username, email, the Jellyfin id and the invite code; it does not store the password. If a step after creation fails it rolls back its own database but does not delete the Jellyfin user, which then keeps the default "all libraries" access (section 3.2).
- **Its API** (header `X-API-Key`, keys made by an admin, no scopes): list admins and servers; list, create and delete invitations; list libraries; list, delete, disable, enable and extend users, change their expiry, and **create a password-reset link for any user**. That last one makes a Wizarr key about as powerful as a Jellyfin admin key: it can take over any account Wizarr has synced, administrators included.
- **Open sign-up:** an invitation with `unlimited` set stays valid after use (`app/services/invites.py`, `is_invite_valid`). That is open sign-up, but the account is live immediately: no approval.
- **Approval:** pull request #1507, "add approval-gated public access requests" (opened 2026-10-26 by a third party, unreviewed, not merged), adds a public request form, an admin review queue and an emailed single-use invite after approval. It is the same idea as this plan. It may land one day; it cannot be relied on, and running an unmerged fork would go against the project's preference for proven code.

**Verdict:** do not build on Wizarr. Integrating would mean either keeping its key on our server (as powerful as an admin key, see above) and sending people through a second site with a different look, or waiting for an unmerged feature. Wizarr can keep running for invitations next to this feature; nothing here touches it. If #1507 is merged later, the owner can compare the two then.

## 5. Options compared

| | **B. Account made at approval** (recommended) | A. Locked account at sign-up | W. Wizarr invite after approval | X. Identity server + SSO/LDAP plugin |
|---|---|---|---|---|
| What the person does | Asks (name, language, note, optional email); after approval opens their link and chooses a password | Chooses name and password at once; after approval just signs in | Asks on our page; after approval gets a Wizarr link and completes the account there | Signs up in the identity server's pages; signs in through it |
| Steps for the person | 2 visits | 2 visits (the second is a normal sign-in) | 2 visits, two different sites | sign-up + new sign-in method |
| Jellyfin admin power on our server | **none**: the owner's admin panel creates the account with the owner's own sign-in | a Jellyfin API key (full administrator, section 3.5) | a Wizarr API key (can reset any synced user's password) | the plugin and identity server hold it |
| Presets at approval | yes, the admin panel's apply engine runs right after creation | only if the server applies them with its admin key | only after the person finishes in Wizarr | not without more tooling |
| What spam can do | fill a capped list in our server | create disabled accounts in Jellyfin (capped), visible in Jellyfin's dashboard and in Wizarr's and Seerr's user imports | fill a capped list | depends on the identity server |
| Who sees the real password | Jellyfin only (browser to Jellyfin) | our server, in memory, on its way to Jellyfin | Wizarr | identity server |
| Pending names leak through Jellyfin's sign-in | no (not in Jellyfin yet) | yes (disabled check, section 3.4) | no | n/a |
| Works with TV and phone Jellyfin apps afterwards | yes | yes | yes | only clients with Quick Connect (SSO) |
| New moving parts | small store + routes in `server/` | same, plus an admin key and a careful create order | same, plus Wizarr API coupling | a new server, a plugin (SSO plugin archived) |

Also considered and rejected: **storing the password chosen at sign-up encrypted for the owner** (the owner's browser holds the private key and decrypts at approval). It gives A's one-step sign-up without an admin key on the server, but losing the browser's storage, or using a second admin device, strands every pending request. Too fragile for the gain.

Option A stays a reasonable alternative if the owner prefers "choose the password once, at the start" over "no admin key on the internet-facing server". If chosen, the account must be created with a random password nobody knows, locked (`IsDisabled`, `EnableAllFolders` false, no folders), read back to verify, and only then given the person's password; rejection deletes it.

## 6. The recommended design (B)

### 6.1 The flow

```
 person's browser                 our server (/wh-api/signup)          owner's admin panel                 Jellyfin
 ─────────────────                ───────────────────────────          ───────────────────                 ────────
 "Create an account" ──POST───────▶ checks (bot, limits, cap)
   name, language,                stores the request (pending)
   note, email?        ◀── ticket (secret, shown once, kept in the browser)
 "Request sent" page
                                                    ◀──GET requests──── "Waiting for approval (n)"
                                                                        owner picks libraries + preset, Approve
                                                    ◀──begin {name}──── lease: state approving, 2 minutes
                                                                        POST /Users/New (random one-time password) ─────▶
                                                    ◀──progress {id}─── records the Jellyfin user id at once
                                                                        POST /Users/{id}/Policy (base + preset + choices) ▶
                                                                        GET  /Users/{id} (verify) ──────────────────────▶
                                                                        preset: POST /Users/Configuration?userId= ──────▶
                                                                        preset: display preferences "wholphin-web-managed" ▶
                                                    ◀──approve────────── one-time password, presets applied
                                  stores it encrypted, state approved,
                                  emails the person if configured
 opens link / same browser ─POST claim──▶ name + one-time password (ticket required)
 signs in to Jellyfin with it ──────────────────────────────────────────────────────────────────────────────────────────▶
 "Choose your password" ─ POST /Users/Password (current = one-time) ─────────────────────────────────────────────────────▶
 writes the language chosen at sign-up as their own setting
 ──POST done──▶ erases the one-time password
 Home, in the chosen language, with the preset's settings
```

### 6.2 The sign-up form

Reached from a "Create an account" link on the sign-in page, shown only while sign-ups are open and the app is locked to one server (`JELLYFIN_URL` set).

| Field | Rule | Why |
|---|---|---|
| Language | required; offered: the languages in the settings (Hebrew and English to start); preselected from the browser (`navigator.languages`, as the app already does), else the server's `DEFAULT_LANGUAGE` from `/config.json` (default-settings study, section 4), else English; changing it switches the form at once | Hebrew users see Hebrew from the first screen; the choice is stored with the request, preselects the matching preset at approval, and becomes the person's own interface language |
| Username | required; Jellyfin's rule (section 3.2) plus our own: 2 to 32 characters, Unicode NFC, no two spaces in a row | it becomes the Jellyfin name; the owner may adjust it at approval if it is taken |
| "Who are you?" | required by default, up to 300 characters, plain text | strangers can ask too; this is what the owner decides on |
| Email | optional by default (owner's choice) | only to send the decision and the set-up link; never passed to Jellyfin or anywhere else |
| hidden | honeypot field; bot-check solution | spam defence (section 7.2) |

No password at this step. The form says in one sentence what is stored and for how long. After sending, the page shows "Request sent" and keeps the ticket in the browser; with an email it also says a message will come.

The public form never says whether a name is taken in Jellyfin: our server cannot see Jellyfin's users (it has no credential), and saying so would turn the form into a name-guessing tool. Names that clash are resolved by the owner at approval.

### 6.3 Storage, shared with the default-settings work

One data folder, `DATA_DIR`, outside `dist/`, the release folders and the repository (for the native install under the git-ignored `dev/native/`; a volume in the Docker setup). One small store module in `server/` serves every feature that needs state:

- one JSON file per concern: `signup.json` now, `catalog.json` when the preset catalog moves to the server (the default-settings study's option B);
- each file carries a `version` number, is written atomically (temporary file, flush, rename) through its own write queue, and refuses a write based on an older version (the 412 of section 6.8);
- one administrator check (section 6.8) and one route prefix, `/wh-api/`, used by both features.

The data is small (tens of records) and the server is one process, so a database would add moving parts without benefit. If it ever grows, Node 24's built-in `node:sqlite` is the next step; `better-sqlite3` is a native module that would complicate the one-file server bundle.

`signup.json`:

```
version
settings: (section 6.8, one object)
requests[]:
  id (16 random bytes, hex), createdAt, state, username, language, note, email?, ticketHash (SHA-256 of the 32-byte ticket),
  lease? { by: admin user id, until }, jellyfinUserId?, presets? (ids applied at approval),
  decidedAt?, decidedBy? (Jellyfin user id of the deciding admin), doneAt?,
  oneTimePassword? (AES-256-GCM: iv, tag, data), oneTimeExpiresAt?, mailState (none | queued | sent | failed)
```

States: `pending` → `approving` (an administrator holds a lease) → `approved` (one-time password waiting) → `done`; `pending` → `rejected`, `withdrawn` or `expired`. An `approving` request whose lease ran out is reported as `unfinished` when a Jellyfin user id was recorded (a half-made account exists), and silently returns to `pending` when none was.

- No IP address, user agent or other device data is written to disk. Rate limiting works on addresses held in memory only.
- Pending requests expire after 30 days. The one-time password is erased when the person finishes, or 7 days after approval (the owner can then make a new link).
- Personal fields (username, note, email) are erased 30 days after a request is decided, withdrawn or expired; the id, state and dates stay for counts.
- The person can withdraw a pending request from the "Request sent" page, which erases it at once.
- The catalog file holds no personal data (default-settings study 3.9).

### 6.4 How the owner approves or rejects

In the admin panel, Users gets a "Waiting for approval" section with a count badge (also on the Overview). The panel asks for the count every 60 seconds, only while the admin panel is open and its tab visible. Each row: name, language, note, email (if any), age, and for an approved request how long its link stays valid. Actions:

- **Approve:** a dialog with
  - the username (editable, with a warning when it already exists in Jellyfin, which the admin panel can see);
  - the **preset** picker (default-settings study 3.5): preselected from the request's language through the settings' `presetsByLanguage` (Hebrew → "Hebrew viewers"), else the catalog's `newUserPresets`; more than one allowed, in order;
  - the libraries (preselected from the settings' default access; a preset that restricts libraries narrows the choice) and the few rights the owner cares about (downloads, Live TV, screens at once);
  - one line saying that new accounts are hidden from the sign-in screen's list of people, so the person types their name to sign in.

  Approve runs section 6.5.
- **Reject:** optional "tell them" (only when `canNotify`); the request is closed.
- **Copy set-up link:** after approval, makes a new ticket (the old one stops working) and shows the full link once, to send by WhatsApp or SMS. Also the fix for "I lost my link". When the one-time password has already expired, the admin panel first sets a fresh one on the account (`POST /Users/Password?userId=`, as administrator) and hands it over with the request.
- **Approval not finished** (state `unfinished`): "Finish" resumes 6.5 from the recorded Jellyfin user id; "Remove" deletes that half-made account in Jellyfin and puts the request back to pending.
- **Resend email** when the last mail failed.
- **Settings:** sign-ups open or closed (one switch, takes effect at once), queue cap, email required, note required, languages offered, default access for new accounts, `presetsByLanguage`, and notifications to the owner (off, one email per request, or a daily digest; email choices only when mail is configured).

The preset definitions themselves are edited in the default-settings work's "Defaults and presets" screens, not here.

### 6.5 What approval does

All Jellyfin calls are made by the admin panel with the owner's own token, the way its "Add user" dialog already works (`src/features/admin/api/users.ts`, `useCreateUser`):

1. `begin` with the final username: the server gives this administrator a 2-minute lease (renewed by each later call). Another administrator gets `409 lease_taken`.
2. Generate a one-time password in the browser (`crypto.getRandomValues`, 24 bytes, base64url).
3. `POST /Users/New` with the name and that password; report the new id with `progress` **at once**, so a closed tab leaves a record of the half-made account.
4. `POST /Users/{id}/Policy` with the whole policy, built in this order, later wins: Jellyfin's defaults (fresh read) → the presets' `policy` parts → the dialog's choices (`EnableAllFolders` false and the chosen `EnabledFolders`, downloads, Live TV access, `MaxActiveSessions`, `LoginAttemptsBeforeLockout`) → fixed safety values that nothing can override (`IsAdministrator` false, `IsDisabled` false, `IsHidden` true, content deletion off, remote control of others off, Live TV management off).
5. `GET /Users/{id}` and compare the saved policy with what was sent.
6. Apply the presets with the default-settings work's apply engine (study 3.4): the native configuration (`POST /Users/Configuration?userId=`, from a fresh read), the `wholphin-web-managed` display-preferences document, and the optional parts (home layout, other apps' skip lengths). Until that engine exists, this step is skipped and the picker is hidden.
7. `approve` with the Jellyfin user id, the one-time password and the preset ids. The server stores the password encrypted and, if the person gave an email and mail is configured, sends "You are approved" with the set-up link.

If step 4 or 5 fails, the panel deletes the new user (`DELETE /Users/{id}`), calls `abandon`, and shows the error; the request is pending again. If step 6 fails, the account is safe (its policy is already right): the panel reports which part failed and offers "Retry presets" before approving. Only the owner's browser and, after step 7, our server know the one-time password, so the moment in step 3 when the account still has every library is not reachable by anyone else. Finishing an `unfinished` approval starts at step 4 with a fresh one-time password set by administrator (step 2 then uses `POST /Users/Password?userId=` instead of creating).

`begin`, `progress`, `approve`, `abandon` and `reject` are idempotent: repeating a call with the same values answers the current row; a call that contradicts the recorded state (another user id, a decided request) answers `409 wrong_state`.

### 6.6 How the person learns, and the finish step

- **Same browser:** the sign-in page shows "Your account request" while a ticket is stored, checks the status on load and every minute while open, and turns into "You are approved: choose your password".
- **Email** (when given and configured): the message carries the set-up link. The ticket is in the link's `#fragment`, which browsers never send to servers, proxies or logs.
- **From the owner:** the "Copy set-up link" button (6.4).

Finishing: the app sends the ticket to `claim`, receives the username and the one-time password, signs in to Jellyfin with them through the existing `loginWithPassword`, shows "Choose your password" (twice, at least 8 characters), calls `POST /Users/Password` with the one-time password as the current one, writes the language chosen at sign-up as the person's own interface language, then calls `done`. Until `done`, a claim can be repeated (a closed tab mid-way is harmless). After that it is an ordinary Jellyfin account: same sign-in in every Jellyfin app, Quick Connect for the TV.

### 6.7 Language, presets and default settings

- The presets carry the server-side part of the person's settings (default-settings study 3.1, layer 3): approval writes them once into the person's own Jellyfin records, so the first sign-in on any device already looks right, and the TV app and jellyfin-web follow the native fields.
- The language the person picked on the form is their own choice, so the finish step writes it as their own setting (the study's layer 4: today the per-user preference `UserInterfaceLanguage` in the browser; once settings follow the person, their `wholphin-web-mine` document). By the study's rules a choice the person made stays theirs even when a preset or a server default changes later.
- Order of work: registration does not wait for presets. Without the settings work, approval offers libraries and rights only, and the finish step still sets the interface language on the finishing device.

### 6.8 The server's API

All under `/wh-api/signup` in the Hono app. JSON in and out (`Content-Type: application/json` required on writes), `Cache-Control: no-store`, bodies capped at 4 KB, no cookies. Tickets travel in the request body, never in a query string or a header.

**Public and ticket routes**

| Route | Who | Does |
|---|---|---|
| `GET /info` | anyone | open or closed, which fields are required, the languages offered |
| `GET /challenge` | anyone | a bot-check challenge (signed, expires in 10 minutes) |
| `POST /` | anyone | creates a pending request; answers `{ ticket }`, the same shape for every accepted request |
| `POST /status` | ticket holder | state, and the username once approved |
| `POST /claim` | ticket holder | username and one-time password, only when approved and not done |
| `POST /done` | ticket holder | erases the one-time password, state done |
| `POST /withdraw` | ticket holder | erases a pending request |

**Administrator routes** (all under `/admin`)

| Route | Does |
|---|---|
| `GET /admin/count` | `{ pending, unfinished, approvedWaiting }`, cheap, for the badge |
| `GET /admin/requests?state=` | the rows below |
| `POST /admin/requests/{id}/begin` `{ username }` | takes or renews the lease; `pending` or `unfinished` → `approving` |
| `POST /admin/requests/{id}/progress` `{ jellyfinUserId }` | records the new account's id; lease holder only |
| `POST /admin/requests/{id}/approve` `{ jellyfinUserId, oneTimePassword, presets }` | `approving` → `approved`; stores the password encrypted; sends the mail |
| `POST /admin/requests/{id}/abandon` | back to `pending`, clears the recorded id (the panel deletes the Jellyfin user first) |
| `POST /admin/requests/{id}/reject` `{ notify }` | `pending` → `rejected` |
| `POST /admin/requests/{id}/link` `{ oneTimePassword? }` | new ticket; answers the full set-up address built from `SIGNUP_PUBLIC_URL`, once; a new one-time password replaces an expired one (without it, an expired one answers `invalid`) |
| `POST /admin/requests/{id}/mail` | sends the last message again; `502 mail_failed` if it fails again |
| `DELETE /admin/requests/{id}` | erases it |
| `GET /admin/settings`, `PUT /admin/settings` | one object, with `version`; a `PUT` carrying an older version answers `412 stale` |

**A row** (`GET /admin/requests`): `id, state, createdAt, expiresAt` (pending: when it expires; approved: when the link stops working), `username, language, note, email?, presetHint` (preset ids suggested by the language), `lease? { by, until }, jellyfinUserId?, presets?, decidedAt?, decidedBy?, doneAt?, mailState, oneTimeExpiresAt?, canNotify` (true when an email is present and mail is configured).

**The settings object:** `{ version, open, maxPending, requireEmail, requireNote, languages, defaultAccess: { libraryIds, downloads, liveTv, maxSessions, lockoutAfter }, presetsByLanguage, notify: { mode: "off" | "each" | "daily", hour, to } }`.

**Errors** are always `{ code, message }` with a fitting status: `not_found` 404, `wrong_state` 409, `lease_taken` 409, `closed` 409, `cap_reached` 409, `mail_failed` 502, `stale` 412, `invalid` 400, `bot_check_failed` 400, `rate_limited` 429 (with `Retry-After`), `unauthorized` 401, `forbidden` 403, `cross_origin` 403, `too_large` 413. With `SIGNUP_ENABLED` off every route answers 404.

**Administrator check** (shared with the catalog routes): the admin panel sends the app's existing header, `Authorization: MediaBrowser Client="…", Device="…", DeviceId="…", Version="…", Token="…"`. The server takes only the token and asks Jellyfin `GET /Users/Me` with `Authorization: MediaBrowser Token="…"` over the internal address, never the other fields (Jellyfin would rename the administrator's device, section 3.4). Only `Policy.IsAdministrator` passes; the user id becomes `decidedBy` and the lease holder. A yes is cached for 60 seconds under the token's SHA-256, never the token itself; a no is not cached.

In development, the Vite dev server mounts the same Hono routes through a small plugin (as `tools/vite-dev-session.ts` already extends the dev server), so `npm run dev` and production behave alike.

### 6.9 The client module and its mock

`src/api/signup/` holds the app's side, delivered **first**, so the admin panel and the sign-up screens can be built before the server exists:

- the types of rows, settings, states and error codes, shared with `server/` (where the one types file lives is decided at build time: the app and the server are separate TypeScript projects);
- `client.ts`: one function per route, sending the admin header from the current session; errors become a typed `SignupError` with the `code`;
- `mock.ts` and `fixtures.ts`: an in-memory implementation of the same interface with rows in every state (pending, approving, unfinished, approved with a failed mail, done, rejected), the lease rules, the 412 on settings, adjustable delay and injected errors. Turned on in development with `VITE_SIGNUP_MOCK=1` in `.env.local`; never part of a production build.

### 6.10 New configuration keys

Read by `server/config.ts`; for the native install in the git-ignored `dev/native/server.env`; `tools/windows/server.example.env` and `docs/deploy.md` gain commented examples. Scripts print which keys are set, never values.

| Key | Default | Meaning |
|---|---|---|
| `DATA_DIR` | none | the shared data folder (6.3); required by any feature that stores state |
| `SIGNUP_ENABLED` | `false` | master switch; off = the routes answer 404 and the link is hidden |
| `SIGNUP_SECRET` | none (required when enabled) | 32 random bytes, base64; derives the bot-check signing key and the encryption key of one-time passwords |
| `SIGNUP_PUBLIC_URL` | none (required when enabled) | the app's public address, for set-up links and emails (never taken from request headers) |
| `JELLYFIN_INTERNAL_URL` | `JELLYFIN_URL` | where the server reaches Jellyfin for the administrator check (on the same PC, the loopback address); shared with the catalog routes |
| `SMTP_URL`, `SMTP_FROM` | none | optional mail; without them there are no emails |

The default-settings study adds `DEFAULT_LANGUAGE` and `DEFAULT_THEME` to `/config.json`; the sign-up form uses the first as described in 6.2.

### 6.11 Libraries

| Need | Choice | Licence | Why |
|---|---|---|---|
| Bot check without third parties | ALTCHA (the `altcha` widget, or only its solver, and `altcha-lib` on the server): proof of work, self-hosted, no cookies, no external calls; the widget's worker runs from `blob:`, which the policy already allows | MIT | maintained (pushed 2026-12), widely used; Cap (Apache-2.0) is not compatible with GPL-2.0-only |
| Rate limits | `hono-rate-limiter` with its in-memory store, or a 30-line token bucket if the lead prefers no dependency | MIT | one process, so memory is enough |
| CSRF origin check, body limit | Hono's own `hono/csrf` and `hono/body-limit` | MIT (already a dependency) | no new package |
| Email (optional) | `nodemailer` | MIT-0 | the standard for Node |
| Crypto, HTTP | Node's `crypto` (random bytes, SHA-256, AES-256-GCM, HKDF) and `fetch` | built in | |

## 7. Security model

### 7.1 Threats and answers

| Threat | Answer |
|---|---|
| Bots fill the form | bot check + honeypot + minimum fill time + per-address and global limits + a capped queue; nothing reaches Jellyfin without the owner's yes |
| Someone floods the queue to block real people | the cap closes the form ("try again later"), the owner is told, and can bulk-reject; limits per address slow one source down |
| Our mailer used to spam strangers | no mail is sent on submission (no "confirm your email" step); at most two mails per request, only after the owner decided, plus a resend the owner asks for |
| Guessing which accounts exist | the public routes know nothing about Jellyfin's users; every accepted request gets the same answer; status needs the 256-bit ticket |
| Stealing a set-up link | ticket only in the link's fragment and the browser's storage; one-time password valid 7 days at most, until the person finishes; finishing revokes every other token of the account (section 3.3) |
| Two administrators approve at once, or a tab closes mid-approval | the lease (6.5): one holder at a time, the new account's id recorded as soon as it exists, "unfinished" shown until someone finishes or removes it |
| Cross-site requests | JSON only (a cross-site form cannot send it without a CORS preflight, and the server sends no CORS headers), plus the same Origin check as the Seerr proxy; administrator routes use a header token, not cookies |
| Script injection through the note or the name | stored and shown as text (React escapes); emails escape it; the policy stays `script-src 'self'` |
| A request sets its own rights | no request field ever reaches a policy: the policy is built only from the owner's choices, the presets the owner picked, and fixed safety values (6.5 step 4) |

### 7.2 Abuse limits (starting values, all settings)

- `POST /wh-api/signup`: 3 per address per hour, 10 per day; 30 per hour for everyone together.
- `GET /wh-api/signup/challenge`: 30 per address per minute. Each solution is accepted once (spent challenges are remembered until they expire). Difficulty about one second on a phone.
- Ticket routes: 30 per address per minute. Administrator routes: 120 per minute per administrator (the badge asks once a minute).
- The form must take at least 3 seconds to fill.
- Queue cap: 25 pending requests; one pending request per email address: a newer request with the same email replaces the older pending one (no "already asked" answer, which would reveal that the address asked).
- The client address is the right-most `X-Forwarded-For` entry, the one the reverse proxy added, so a client cannot choose its own address. The Seerr proxy's `first()` reading should not be copied here.

### 7.3 Where credentials live

- **No Jellyfin administrator credential on our server**, in any file or variable. Jellyfin writes for sign-up happen only in the administrator's browser, with the token the admin panel already uses. Administrator tokens pass through the server only to be checked with Jellyfin, and are never stored.
- `SIGNUP_SECRET` in the git-ignored configuration only; never logged, never sent to a browser.
- One-time passwords: encrypted at rest, erased on finish or after 7 days; each opens only one new account with the libraries the owner chose.
- Tickets: only their SHA-256 is stored (they are 256-bit random values, so a fast hash is enough); compared by looking up the hash.

### 7.4 Passwords

The real password goes from the person's browser to Jellyfin only (section 6.6), where it is stored as PBKDF2-SHA512 (section 3.3). Our server never receives it. The finish screen asks for at least 8 characters; Jellyfin itself has no rule.

### 7.5 Logging

One line per event, with the request id only: "signup created", "approval begun/approved by <admin user id>", "abandoned", "rejected", "mail sent/failed". Never usernames, emails, notes, tickets, passwords, tokens or addresses. The existing access log already writes paths only; the new paths carry random ids, nothing personal.

### 7.6 If our server is compromised

- **Only the data folder leaks** (a backup copied somewhere, a file-read bug): names, notes and emails of pending and recently decided requests, and the preset catalog (no personal data). Ticket hashes and encrypted one-time passwords are useless without the secret.
- **The data folder and the configuration leak:** additionally the one-time passwords of approved people who have not finished yet (a few at most, for 7 days, each opening one new, limited account), and the bot-check key (bots could skip the proof of work; the limits and the cap still hold). No Jellyfin administrator power: there is none to leak. Under option A this case would hand over a full Jellyfin administrator key, which can install a plugin and so run code on the owner's PC.
- **The server process is taken over:** it already runs as the owner's Windows account and serves the app's JavaScript, so an attacker could read Jellyfin's files or wait for the owner to open the admin panel. That is true today, without sign-up; the feature adds no new path. A separate low-privilege Windows account for the server would reduce it (section 11).

### 7.7 Off switches

- The admin panel's "Sign-ups open" switch, at once.
- `SIGNUP_ENABLED=false` and a restart: the routes disappear.
- Deleting `signup.json` with the server stopped erases all requests (the catalog file is separate and stays).

### 7.8 What this does not solve

- Anyone can ask; the owner's judgement is the real filter, which is why the note is required by default.
- Jellyfin itself tells whether a name exists through its sign-in (section 3.4) and through `/Users/Public` for accounts that are not hidden. That is Jellyfin's behaviour and unchanged here.
- A wrong email address means the person waits for the owner's link instead.

## 8. Split of work and estimate

| Who | Work | Agent-days |
|---|---|---|
| Backend / authentication developer | `src/api/signup/` types, client and mock **first** (6.9) | 0.5 |
| Backend / authentication developer | `server/`: shared data-folder store and administrator check (reusable by the catalog), `/wh-api/signup` routes with the lease and idempotency rules, bot check, limits, encryption, optional mail and daily digest, configuration keys, unit tests with a fake Jellyfin; dev-server mount | 4 |
| Backend / authentication developer (or the lead's choice of builder) | sign-up, "request sent", request card on the sign-in page, finish screens in `src/features/setup/`, from the designer's mockups | 1.5 |
| Admin panel developer | "Waiting for approval" list and badge, Approve dialog (libraries, rights, preset picker, name clash warning, hidden-from-sign-in note), the lease and "unfinished" handling, Reject, Copy set-up link, Resend, Settings (agreed) | 2.5 |
| Designer | the public screens (form, sent, pending, approved, choose password, closed, full, errors, phone and desktop, Hebrew and English), the two emails and the digest, the admin screens above | 2 |
| Backend developer + Android usage engineer | end-to-end tests against a throwaway Jellyfin: full path, rejection, lost link, cap, limits, a tab closed mid-approval; one pass on the phone emulator | 1 |
| Independent reviewer | security review of `server/` additions and the finish step before it goes live | 0.5 |
| **Total** | | **about 12** |

Not counted here: the preset catalog, editor and apply engine (default-settings study section 7). Approval step 6 uses that engine when it exists; the picker in the Approve dialog is the study's own 0.5-day item. If the catalog moves to our server (the study's option B), the data folder, store module and administrator check already exist, so the study's 2.5 days for option B shrink to about 1 (the catalog routes and their tests).

Order: owner decisions → mock client first, then server and mockups in parallel → screens and admin UI → tests and review → a trial on the live site with sign-ups **closed**, opened only when the owner says so.

## 9. Test plan

- Unit tests (Vitest, next to the code): validation, limits, ticket handling, encryption round trip and tamper detection, the state machine (lease taken, renewed, expired with and without an id; idempotent repeats; `wrong_state` on contradictions; expiry; withdraw), settings versioning (412), the administrator check against a fake `/Users/Me` (only the token is forwarded), the client-address rule, the mock against the same contract tests as the real client.
- End to end (Playwright, headless and muted) against a throwaway Jellyfin only: approve with restricted libraries and confirm the new account sees only those; reject; finish twice; finish after the 7-day limit (clock faked); cap reached; an approval whose policy call fails leaves no user behind; a tab closed after the create call shows "Approval not finished", and both Finish and Remove work.
- Never against the live Jellyfin: no test user is created there.

## 10. Questions for the owner

1. **B or A?** B (recommended): the person chooses their password after your approval; our server holds no master key. A: they choose it when they ask; our server must hold a Jellyfin key that can do anything.
2. **Email:** do you want emails, and if so from which mail account (it needs an outgoing-mail login)? Without email, people see the answer on the same device, or you send them their link. If yes: an email to you per request, a daily summary, or none?
3. Should email be **required**, optional, or not asked?
4. Should "Who are you?" be required?
5. **Default access** for approved people: which libraries, downloads, Live TV, how many screens at once, lockout after wrong passwords. Or "the same as" one existing user.
6. **Presets:** should a Hebrew request get "Hebrew viewers" preselected? (What goes into that preset is the default-settings study's question 5.)
7. Should people be told when they are **not** approved?
8. Which **languages** on the form: Hebrew and English to start, or all the app's languages?
9. Minimum **password length** (8 suggested).
10. Keep **Wizarr** for invitations alongside this? (Nothing here changes it.)
11. Start with sign-ups **closed** on the live site until you open them? (Suggested: yes.)

### The owner's answers (2026-12-08)

1. **B.** The person chooses their password after the approval; our server holds no master key.
2. and 3. **Email: optional, later.** Build the logic now (the field, its checks, keeping it encrypted with the request), but keep the field switched off: nobody can enter an email yet. When it is switched on, the form must say what the email is for: recovering the password in the future. Terms of service for it are a future item. No outgoing mail is set up now, and no notification emails are sent.
4. **"Who are you?" is required.**
5. **Nothing pre-ticked.** The server has private libraries that nobody else may reach. The Approve window starts with no library and no right ticked, and there is no "usual choice". Jellyfin gives a newly created user every library by default, so the account must never be usable before its policy is set to exactly the ticked libraries. If setting the policy fails, the account is deleted.
6. **Yes:** a request in Hebrew gets "Hebrew viewers" pre-picked once the default-settings work exists. Until then Approve offers the libraries only.
7. **Yes**, a short polite "not approved" note on the device the person asked from.
8. **Hebrew and English.**
9. **Any length, and an empty password is allowed.** If it is left empty, a warning comes before it is accepted. The owner's sense of the text: "Not putting a password makes your account accessible to all."
10. **Wizarr: replace it later.** A later plan moves invitations into the admin panel so that Wizarr can be retired. Nothing is built for that now.
11. **Sign-ups start closed** on the live site until the owner opens them in the admin panel.
12. (Added) **New accounts as circles on the sign-in page:** decided together with the study of who may see the circles at all (`hidden-users-plan.md`). Until then new accounts are hidden from the sign-in page and their owners type their name.

### The owner's answers to the flowchart questions (2026-12-08)

The designer's flowcharts (canvas row "Flowcharts") raised these questions. They hold for sign-up and for password reset.

1. **Wrong passwords never lock by default** (unlimited). The owner can set a limit: a default for new accounts in Sign-up settings, and per person. Check in Jellyfin's source which `LoginAttemptsBeforeLockout` value means "never" (the dashboard's help text suggests -1, while 0 means Jellyfin's default of 3).
2. **A locked or switched-off account** sees "Your account is locked. Ask the owner.", with a way into "Forgot password?" (which unlocks on approval).
3. **Asking again after a rejection** (sign-up or reset): allowed after a waiting time the owner sets in Sign-up settings. **By default, at any time.**
4. **A sign-up request with no answer for 30 days** expires. The person's card then says "No answer yet" with a button to ask again.
5. **An expired set-up or reset link** (7 days) shows "Link expired" with "Ask for a new one". That puts a request for a fresh link into the owner's list, approved with one click.
6. **A name renamed at approval** is shown plainly on "You are in!" (for example "Your name is Dana B").
7. **Being told a request is waiting:** the count badge for now. A **push notification (web or phone) should become an option** later (backlog).
8. **Invitations** (later, replacing Wizarr) are **pre-approved** with the libraries ticked when the invitation is made. The person only chooses a name and a password.

## 11. Noticed outside the scope (not acted on)

- **Jellyfin behind the reverse proxy:** whether Jellyfin sees the real address of internet visitors depends on its known-proxies setting. If it sees only the proxy's local address, every visitor counts as "local": the forgot-password PIN file is written for internet requests, and the "allow remote connections" switch of a user stops having effect. Worth checking in Jellyfin's network settings; nothing was read or changed.
- **The production server's Windows account:** the server runs as the owner's own account. A separate account with access to `dev/native/` only would limit what a compromise of the server could reach (section 7.6).
- **Forgot password:** Jellyfin's own flow needs the administrator to read a file on the server. The same pieces (ticket, owner approval, one-time password) give a "forgot password" request that the owner approves in the admin panel: planned in [password-reset-plan.md](password-reset-plan.md).

## 12. Sources

- Jellyfin server, tag `v10.11.11`: `Jellyfin.Api/Controllers/UserController.cs`, `StartupController.cs`, `QuickConnectController.cs`, `ApiKeyController.cs`; `Jellyfin.Api/Auth/CustomAuthenticationHandler.cs`; `Jellyfin.Api/Helpers/RequestHelpers.cs`; `Jellyfin.Server.Implementations/Users/UserManager.cs`, `DefaultAuthenticationProvider.cs`, `DefaultPasswordResetProvider.cs`; `Jellyfin.Server.Implementations/Security/AuthorizationContext.cs`; `Emby.Server.Implementations/Session/SessionManager.cs`, `QuickConnect/QuickConnectManager.cs`, `Cryptography/CryptographyProvider.cs`; `Jellyfin.Data/UserEntityExtensions.cs`; `MediaBrowser.Model/Users/UserPolicy.cs`, `Cryptography/Constants.cs`.
- [../admin/api-inventory.md](../admin/api-inventory.md): the 10.11.11 OpenAPI inventory (anonymous operations, policies).
- [../settings/default-settings-research.md](../settings/default-settings-research.md): presets, layers, the catalog and its storage options, the apply engine.
- Wizarr `v2026.12.0`: `app/models.py`, `app/services/media/jellyfin.py`, `app/services/invites.py`, `README.md`; pull request `wizarrrr/wizarr#1507`; the API description of a running instance (`/api/swagger.json`, version 2.2.1).
- Plugins: `jellyfin/jellyfin-plugin-ldapauth` (README), `9p4/jellyfin-plugin-sso` (README, archived).
- Libraries: `altcha-org/altcha`, `altcha-org/altcha-lib`, `rhinobase/hono-rate-limiter`, `nodemailer/nodemailer` (licences and activity read from GitHub on 2026-12-08).
- This repository: `server/*.ts`, `src/api/session.ts`, `src/features/setup/LoginDialog.tsx`, `src/features/admin/api/users.ts`, `src/features/admin/users/AddUserDialog.tsx`, `src/i18n/index.ts`, `docs/ARCHITECTURE.md` sections 15 and 24.
