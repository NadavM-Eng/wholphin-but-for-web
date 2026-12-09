<!-- Plan for "Request content without a Seerr sign-in": the administrator connects Seerr once, our server acts for each viewer as their own Seerr account, and viewers without access ask for it. Reviewed by the security engineer (review 9); built as described. -->

# Request content without a Seerr sign-in: plan

Status: built (2026-12-09). The security engineer marked the plan ready in review 9, with conditions M1 to M7 (must), S1 to S4 (should) and some low items. All are in, and each is named where it applies below.

The owner's request, in short:
- the administrator connects Seerr once;
- viewers never sign in to Seerr;
- we find each viewer's Seerr account in Seerr's own user list;
- with request permission it just works; without it, they can ask for it.

The Seerr facts below are from Seerr 3.1.0's source; section 7 lists them.

Code:
- `server/seerrAccess/`: the server side; `serverMode.ts` puts it together.
- `src/api/seerrAccess/`: the shared shapes and the client.
- `src/api/seerr/client.ts` (`seerrViaServer`): the app's Seerr calls in server mode.
- `src/features/requests/AccessPanel.tsx` and `useBrowseOnlyAccess.tsx`: the viewer's screens.

## 1. Connecting Seerr once (administrator)

**Switching it on.** `SEERR_SERVER_MODE=1` needs:
- `SEERR_URL`, either `https://` or an address inside this network (a private address, or a name without a dot or with a local suffix). The key goes with every call, so it is sent in the clear only inside the network.
- `DATA_DIR`.
- `JELLYFIN_INTERNAL_URL` or `JELLYFIN_URL`.
- `SEERR_API_KEY`, or `SIGNUP_SECRET` so that a key set in the admin panel can be kept sealed.

`/config.json` then says `seerrServer: true`.

**The key lives on our server only:**
- `SEERR_API_KEY` in `server.env` wins.
- Otherwise the key an administrator set in the admin panel. It is kept in `DATA_DIR/seerr.json`, sealed with AES-GCM under its own key, derived from `SIGNUP_SECRET` ("seerr key v1"). `SIGNUP_SECRET` lives in `server.env`, not in `DATA_DIR`, so a copy of `DATA_DIR` alone does not give the key.
- A sealed key that cannot be opened counts as no key: "not configured", with no crash and no fallback.
- The key is never sent to a browser, logged, put in `/config.json`, or put in an error message.
- The start-up line says only where the key comes from.
- `SEERR_SERVER_MODE` and `SEERR_API_KEY` are in SERVER_KEYS.

**Admin routes.** They live under `/wh-api/seerr-access/admin/connection`, behind the admin check that needs `IsAdministrator === true` (M2). The shapes are in `src/api/seerrAccess/types.ts`.
- `GET` answers with:
  - whether a key is configured, and its source (the environment or the admin panel);
  - the state: `ok`, `bad_key`, `unreachable`, `not_configured`, `csrf_on`, `jellyfin_login_off` or `unsafe`;
  - when it was checked, Seerr's version, and which Seerr account the key acts as;
  - the Seerr address and how many Seerr users there are. The address is built from the cleaned `SEERR_URL` (origin and path only, so a `user:password@` part never shows). It is shown to administrators only: never in `/config.json`, a viewer's answer or an error;
  - `duplicateLinks`: how many Jellyfin accounts are linked to more than one Seerr account.
- `GET ?check=1` asks Seerr now ("Test again"). Without it, the answer is the last check, at most a few minutes old.
- No answer ever holds the key, nor any part of it (no "ending in …").
- `POST /test { apiKey }` checks a key and keeps nothing.
- `PUT { apiKey }` checks the key again before keeping it. It can answer `bad_key`, `unreachable`, or 409 `env_key` when `SEERR_API_KEY` is set.
- `DELETE` removes a key set in the admin panel.
- Testing and saving are limited to 10 a minute per administrator.
- The Seerr address is the server's `SEERR_URL`, shown read-only. Administrators never type it.

**The connection check** (S2, S3, CSRF) runs again when the last check is a few minutes old, after the key changes, and on "Test again":
1. The key, sent as Seerr's owner, must answer `/auth/me` as user 1. Otherwise the state is `bad_key`, `unreachable` or `unsafe`.
2. Seerr's public settings must say its Jellyfin sign-in is on. Otherwise the state is `jellyfin_login_off`, and our server does not act for viewers.
3. The user list is read again.
4. **S3:** `/auth/me` is asked with `X-Api-User` set to an account other than the owner's, and must answer as that account. Otherwise the state is `unsafe`, and our server does not act for viewers until a later check passes.
5. Seerr's network settings must have CSRF protection off. Otherwise the state is `csrf_on`; section 4b explains it.

## 2. Acting for a viewer

New route: `/wh-api/seerr/*`. The old `/seerr-proxy` stays, for images and for the manual Connect when server mode is off.

1. **Who is asking.** The app's own Jellyfin `Authorization` header, checked against Jellyfin's `/Users/Me`, with the answer cached 60 s.
   - Writes check it fresh, skipping the cache (S4).
   - Disabled accounts are refused.
   - **M4:** an account without a password (`HasPassword` not true: a shared guest) is refused with `no_password`. It never acts in Seerr, never asks, and is never imported.
2. **Which Seerr account (M6).** The Seerr account whose `jellyfinUserId` matches the viewer's Jellyfin id, compared as lowercase 32 hex characters.
   - **Exactly one** match acts.
   - No match: `403 no_seerr_account`, and nothing is sent to Seerr.
   - Two or more: `409 account_conflict`. The admin panel shows the count.
   - The user list is read at most once a minute for everyone together, as Seerr's owner. Only ids and Jellyfin links are kept, never names or e-mail.
3. **One way to call Seerr (M1).** `seerrClient.ts` is the only code that sends the key:
   - to `SEERR_URL` only, checked again on every call;
   - `redirect: 'manual'`, with any 3xx treated as an error (a redirect must not carry the key elsewhere);
   - a time limit, and answers of at most 4 MB.
4. **Acting as someone (M2).**
   - Every call names its Seerr user in `X-Api-User`: a plain positive integer, never empty, never missing. Seerr treats a missing user as its owner (7.1).
   - There are two separate ways to make the acting user.
     - The viewer's comes only from a match, and has no default.
     - The owner's lives in its own module (`ownerActor.ts`), which only the admin side imports. A test checks that the viewer routes cannot reach it.
   - The Seerr client refuses a user made any other way.
   - The person may be Seerr's owner when it is their own account (Q1).
5. **Built from scratch (M3).**
   - **Request headers:** only Accept, a JSON Content-Type, Accept-Language, and the two key headers. Nothing of the browser's request is copied.
   - **The answer:** our server parses Seerr's JSON and sends its own, with `Cache-Control: private, no-store` and `Vary: Authorization`.
6. **Only what a viewer needs today.** Everything else gets 404 before Seerr is asked. Each route's query keys are typed and bounded: ids, pages and offsets are digits; `take` is at most 100 (the calendar reads 100 at a time); search text is at most 200 characters. Unknown query keys are left out.
   - GET `/settings/public`, `/auth/me`.
   - GET `/search`, `/discover/…` (trending, films, shows, upcoming, genre sliders), `/watchproviders/movies|tv`.
   - GET `/movie/:id` and `/tv/:id`, each with `/ratings`, `/similar` and `/recommendations`; GET `/person/:id/combined_credits`.
   - GET `/request`.
   - POST `/request`: the body is rebuilt from known fields.
     - Never `userId`: no one asks on someone else's behalf.
     - The server, profile, folder, language-profile and tag choices are kept only for viewers allowed advanced requests (REQUEST_ADVANCED, MANAGE_REQUESTS or ADMIN).
   - PUT and DELETE `/request/:id` (M5): **our server checks ownership before an edit or a delete**.
     - It reads the stored request as the viewer and compares its requester with the viewer's account.
     - Delete: their own request, or a viewer who manages requests.
     - Edit: their own request while it is still waiting, or a viewer who manages requests.
     - An edit's kind (film or show) is taken from the stored request, never from the browser. The rest of the body is rebuilt as for a new request.
   - GET `/user/:id/quota`: the viewer's own id only.
   - GET `/service/radarr|sonarr[/:id]`: only for viewers allowed advanced requests. These routes describe the media servers' folders.
   - **Never** forwarded:
     - settings, except the public ones;
     - user administration, and anyone's user settings;
     - sign-in routes other than `/auth/me`;
     - watchlists, media, issues, blocklists, override rules.
7. **Other people's records (S1).** In every answer, each user record other than the viewer's own is cut to its id, display name and picture. Seerr includes the full record of every requester on a title page.
8. **Writes.**
   - Same-origin and JSON only (the shared guard).
   - Limits: 120 calls a minute per viewer, 30 of them writes, and 300 a minute per address.
   - Bodies are at most 64 KB, cut while they arrive (Hono's bodyLimit).
9. **Low items from the code review** (security review 9, C1 to C4):
   - A display name that is an e-mail address is never shown; Seerr uses the address in place of a missing name.
   - When Seerr itself fails (a 5xx), viewers get our own plain message, never Seerr's words.
   - After 20 tokens a minute that Jellyfin does not know, an address is refused for a while, as on the QR and settings routes.

## 3. What the viewer sees

These are the designer's boards, RQ-Access and RQ-No-Permission.
- **A Seerr account with request permission:** no panel. Request content and Discover work at once, with no Connect form.
- **A Seerr account without request permission (browse only):**
  - search and the lists work;
  - a quiet note under the search says so;
  - every Request or Choose seasons button reads "Ask for access" and opens a small dialog with an optional note;
  - there is no allowance line.
- **No Seerr account:** the panel replaces today's Connect form. It offers "Ask to request films and shows" with an optional note.
- **Waiting:**
  - "Asked. Waiting for approval", how long ago, and "Cancel the request";
  - the ask is checked every minute while the page is open, and again when it comes back into view.
- **Approved:** "You can request now" for 1.5 s, then the page opens. An approval that happened before the page was opened is treated as a fresh start. For example, the account was removed in Seerr since; then the person can ask again.
- **Declined:** the owner's optional reason, and the day they may ask again (7 days later). Until then, Ask again is disabled.
- **A Jellyfin account without a password:** "This account can't request content", with no ask.
- **Discover, without an account:** a line and a button to Request content, where the person can ask.
- **Settings › Discover:** "Connected through this server", with nothing to sign in to or remove.
- People without a Seerr account cannot search Seerr: there is no account to search as. The search field stays, and the panel shows.

## 4. Asking for access

**Viewer routes,** under `/wh-api/seerr-access`, with Jellyfin auth:
- `POST /ask { note? }` records one waiting ask per person.
  - Our server decides the reason, `no_account` or `no_permission`; the browser never sends it.
  - Someone who can already request gets "approved", and nothing is stored.
  - The note is plain text of at most 200 characters. Control characters and direction-changing marks are removed.
- `GET /mine` answers with the person's state (none, waiting, approved or declined), the reason, when, when they may ask again, and the owner's note.
- `DELETE /mine` withdraws a waiting ask.

**Admin routes,** behind the admin check:
- `GET /admin/count` and `GET /admin/asks?state=`;
- `POST /admin/asks/:id/approve`, `POST /admin/asks/:id/decline { reason? }`, `DELETE /admin/asks/:id` (decided asks only);
- `POST /admin/grant { jellyfinUserId }`: the sign-up approval's "Requests" tick.
  - It makes the same writes, under the same rules (M4, M6, M7), as an approval, for an account the administrator has just made. It is not limited to non-administrators.
  - Every grant is stored as an approved row with reason `granted`, the administrator's id and the time, so the list shows everyone who got access through us and who gave it.
  - The admin panel sends the Id from Jellyfin's create-user answer, never from the form, and only once the account exists.
  - If the grant fails, the sign-up still stands, and the panel says the requests were not granted, with a way to try again.
- `GET /admin/events`: a live stream with the same shape as the sign-up queue's. It is its own stream, because either feature can be off.

**Errors** are `{ code, message }`: `not_configured`, `unreachable`, `bad_key`, `csrf_on`, `jellyfin_login_off`, `unsafe`, `user_gone`, `not_eligible`, `account_conflict`, `too_soon`, `too_many`, plus the usual ones.

**Storage.** Asks are kept in `DATA_DIR/seerr-access.json`: the Jellyfin id, the name when they asked, the reason, the note, times, the state, who decided, and what the approval left. Never addresses. Decided asks are removed after 30 days.

**Approving** makes the only writes to Seerr, and only on an administrator's click:
1. **M7:** the person is read from Jellyfin with the approving administrator's own token. Their `Id` must be 32 lowercase hex characters and the very person asked about. A disabled account, or one without a password, is `not_eligible`; a missing one is `user_gone`.
2. If they have no Seerr account, `POST /user/import-from-jellyfin { jellyfinUserIds: [that Id] }` is sent, for one person at a time. Seerr gives them its own default permissions. The user list is then read again to confirm exactly one account exists.
3. If the account still cannot request, its permissions are read fresh, and only REQUEST (32) is added. Nothing is removed; Seerr replaces the whole set (Q2).
4. The answer, and the row in the admin panel, record what the person ended up with: their Seerr id, whether an account was made, and whether their requests approve themselves (`autoApprove`: `all`, `movies`, `tv` or `none`). Seerr's defaults may include automatic approval.
5. Both writes act as Seerr's owner (user 1), named explicitly, from the admin routes only.

Approving someone who can already request writes nothing.

**Limits:**
- one waiting ask per person, and at most 200 waiting;
- 5 asks per person a day, and 30 an hour per address;
- asking again after a decline waits 7 days.

## 4b. Seerr's CSRF protection

- With Seerr's "CSRF protection" on (it is off by default), Seerr refuses our server's POST, PUT and DELETE (7.12).
- The connection check reports this as `csrf_on`, with the plain advice to turn the setting off.
- While it is on:
  - reading works;
  - requests, edits and deletions answer `csrf_on`;
  - approvals and the sign-up "Requests" tick are refused with the same code;
  - asking for access still works, because it writes nothing to Seerr.

## 5. Keeping today's manual Connect

- **Server mode off:** everything is as today.
- **Server mode on:**
  - the Connect form is not offered;
  - the app sends no Seerr key and no Seerr cookie, only the person's Jellyfin sign-in, to our own server;
  - a person who had linked by hand simply goes through the server.

## 6. Tests

All tests run against a Seerr stand-in (`server/seerrAccess/seerrStandIn.ts`) and a Jellyfin stand-in. The real key is never in a test or tool.

**Server tests** (`server/seerrAccess/*.test.ts`) cover:
- **Who acts:**
  - every call names its user, from scratch, with headers from the browser ignored;
  - the viewer routes cannot reach the owner's actor, and only the two builders make actors;
  - a user built by hand is refused.
- **What may be asked:**
  - the allowlist refuses before Seerr is asked;
  - query keys are typed and bounded;
  - request bodies are rebuilt;
  - our ownership checks for edit and delete hold, including for a viewer allowed to see everyone's requests;
  - only the viewer's own quota, and the Radarr details only for advanced requests;
  - other people's records are cut;
  - writes from other sites are refused.
- **Who is refused:** a guest, a disabled account, a person linked twice, and a person with no account.
- **The connection check:** `unsafe` when Seerr ignores `X-Api-User`, `jellyfin_login_off`, and `csrf_on`.
- **The key:**
  - never in an answer;
  - sealed on disk;
  - a broken or foreign seal counts as no key;
  - the environment's key wins and cannot be replaced.
- **Asks and approvals:**
  - asking, importing exactly one id, adding only REQUEST to a fresh read, and recording automatic approval;
  - decline with the owner's reason, asking again too soon, withdrawing;
  - guests, disabled accounts and unknown people are never imported;
  - the sign-up grant.
- **Configuration and the user list:** the configuration checks, and the user list read once a minute.

**App tests** (`src/api/seerr/serverMode.test.ts`, `src/features/requests/AccessPanel.test.tsx`, `src/api/seerrAccess/*.test.ts`) cover:
- calls in server mode;
- the account states;
- the panel's states;
- the client and the mock.

**The browser check** runs headless and muted against the stand-in. Sign-in uses the test account on the throwaway Jellyfin, which is signed out afterwards.

## 7. Seerr 3.1.0 facts (from source)

Read from https://github.com/seerr-team/seerr at tag `v3.1.0` (package.json "3.1.0"), 2026-12-09, and checked again by the security engineer. Paths are relative to the repository; nothing was run.

1. **API key and user** (`server/middleware/auth.ts` L13-32):
   - With a matching `X-API-Key`, Seerr acts as user 1 unless `X-API-User` names someone else. An empty value also means user 1.
   - An id that does not exist leaves the request unauthenticated.
   - Header names are case-insensitive.
   - Seerr reads the id with `Number()`, which accepts more than plain digits.
2. **That user's permissions apply:** the auth middleware checks the acting user's own permissions (auth.ts L48). ADMIN passes every check (`server/lib/permissions.ts` L47-74).
3. **Permission values** (`server/lib/permissions.ts` L1-32): as in our `src/api/seerr/permissions.ts`. For example REQUEST 32, AUTO_APPROVE 128, REQUEST_ADVANCED 8192, REQUEST_VIEW 16384, MANAGE_REQUESTS 16, MANAGE_USERS 8, ADMIN 2, REQUEST_MOVIE 262144, REQUEST_TV 524288.
4. **`GET /user`** (`server/routes/user/index.ts` L35-120):
   - Any signed-in user may call it.
   - Each user includes `jellyfinUserId` and `permissions`.
   - There is no lookup by Jellyfin id, so we page and match.
   - The database has no unique rule on `jellyfinUserId` (`User.ts` L91-92).
5. **`POST /user/import-from-jellyfin`** (`user/index.ts` L652-717):
   - Needs MANAGE_USERS and Seerr's own Jellyfin settings. The body is `{ jellyfinUserIds: string[] }`.
   - New users get Seerr's default permissions; existing ones are skipped.
   - Seerr matches the exact id string, so our server sends only an id it has just read from Jellyfin, one at a time.
6. **Permissions** (`server/routes/user/usersettings.ts` L640-704):
   - GET or POST (not PUT). `{ permissions: number }` replaces the whole set. Needs MANAGE_USERS.
   - Refused for user 1 and for the caller itself.
7. **`GET /auth/me`** (`server/routes/auth.ts` L24-47): the acting user, with permissions.
8. **Requests** (`server/routes/request.ts`, `server/entity/MediaRequest.ts`):
   - Who may read, make, edit and delete requests follows the acting user's permissions, and Seerr stores a request's options as sent.
   - Our server therefore rebuilds request bodies and checks ownership itself before an edit or a delete (section 2).
   - Approve, decline and retry need MANAGE_REQUESTS and are not forwarded.
9. **Service** (`server/routes/service.ts`): available to any signed-in user, and describes the media servers' folders. Our server forwards it only for advanced requests.
10. **Quota** (`user/index.ts` L719-750): one's own, or with MANAGE_USERS and MANAGE_REQUESTS.
11. **State-changing routes:**
    - settings and override rules need ADMIN (main settings include the API key);
    - user writes, imports and permissions need MANAGE_USERS;
    - media and request status need MANAGE_REQUESTS;
    - a user's own settings routes are open to that user;
    - none of these are forwarded for viewers.
12. **CSRF** (`server/index.ts` L182-199): off by default. When on, it applies to every non-GET request, API-key ones included.
13. **Images and the validator:**
    - `/imageproxy/*` and `/avatarproxy/*` need no auth, and the old proxy keeps serving them.
    - `/avatarproxy` can leave a request unanswered, so every call has a time limit.
    - The OpenAPI validator answers 404 or 405 for undocumented paths and methods.

## 8. Accepted residual

- The key acts as Seerr's owner for the admin side. Through Seerr's settings it reaches Seerr's own Jellyfin API key.
- Before this feature, our server held no administrator credential.
- The lead or the owner accepts this before go-live (security review 9).
