<!-- Research and plan for limiting who sees the people on the sign-in page: what Jellyfin 10.11's public user list returns and to whom, how it decides local or remote behind a reverse proxy (checked on the throwaway servers), the options with what each really hides, the recommended mode for useSignInPeople, the split of work and the owner's questions. -->

# Who sees the people on the sign-in page: research and plan

Status: research and plan only (2026-12-08). No code. Jellyfin facts come from its source at tag `v10.11.11` (commit `1fbd873`), as in [registration-plan.md](registration-plan.md); the local-or-remote question was checked on the two throwaway test servers (Jellyfin 10.11.11 in Docker) with read-only requests and one test sign-in that was signed out again. No setting was changed anywhere. The owner's short version is [hidden-users-for-owner.md](hidden-users-for-owner.md).

## 1. Summary

- **Where the circles come from.** "Who's watching?" shows the people saved in this browser plus Jellyfin's anonymous `GET /Users/Public`. That call answers anyone on the internet, and for every listed person it returns much more than a name: whether the account has a password, whether it is an administrator, when it last signed in, its whole policy and configuration (section 2.1).
- **Only Jellyfin's own "Hide from sign-in screens" (`IsHidden`) takes a person out of that answer**, for every app at once (our site, Jellyfin's own web interface, TV apps). Only an administrator can set it. Every account Jellyfin creates starts hidden, the first administrator included, so the people listed today were all un-hidden by hand at some point (section 2.2).
- **"Only the home network sees the list" does not exist in Jellyfin.** Its network filter drops only people whose own "Allow remote connections" is off, never the list as a whole. And behind a reverse proxy that Jellyfin does not know as a proxy, every visitor looks local anyway: confirmed on the throwaway servers, where a forwarded internet address was ignored and Jellyfin recorded a private address (sections 2.3, 2.4).
- **Anything done only in our page is cosmetic** while Jellyfin still lists the people: the list stays one request away, and Jellyfin's own web interface shows it on its sign-in page.
- **Recommendation, step 1:** hide everyone in Jellyfin (one admin-panel action for all accounts) and switch our page to **"people saved on this device"**, Netflix-style: a device shows the circles of the people who signed in on it; a new device shows "Another account" (name and password, or Quick Connect). Make that a per-site **mode** (`everyone`, `saved`, `nobody`) that `useSignInPeople` applies in one place. About **3 agent-days**.
- **Step 2, only if wanted later:** a **household list** kept by our own server, which people join themselves ("Show me on this site's sign-in screen", no owner click), shown only to devices that pass the gate the owner picks: a family member is signed in on it, a household passcode, or the home network. Real, because Jellyfin itself lists nobody. About **6 agent-days**.

## 2. Facts

### 2.1 What `GET /Users/Public` returns, and to whom

| Fact | Source |
|---|---|
| Anonymous (no `[Authorize]`). Before the startup wizard is finished it lists everyone; after, it calls the shared helper with `isHidden: false, isDisabled: false, filterByDevice: true, filterByNetwork: true` | `Jellyfin.Api/Controllers/UserController.cs:107-118` |
| The helper drops disabled and hidden accounts, then applies the two filters below, sorts by name and builds a full `UserDto` per person | `UserController.cs:621-658` |
| **Device filter:** only when the request carries a device id claim. Claims exist only when the request has a token: without one the authentication handler returns "no result" and sets no claims, so for an anonymous caller (our sign-in page) this filter never runs | `UserController.cs:635-643`; `Jellyfin.Api/Auth/CustomAuthenticationHandler.cs:46-50`; `Jellyfin.Api/Extensions/ClaimsPrincipalExtensions.cs:31-32`; `Jellyfin.Server.Implementations/Devices/DeviceManager.cs:235-247` (per-user "allowed devices") |
| **Network filter:** when the caller's address is not local, only accounts whose own policy has `EnableRemoteAccess` stay. It never hides the list from remote callers as such; it hides people who could not sign in from outside anyway | `UserController.cs:645-651`; the same rule at sign-in: `Jellyfin.Server.Implementations/Users/UserManager.cs:595-603` |
| **Each listed person comes with:** name, id, picture tag, `HasPassword`, `LastLoginDate`, `LastActivityDate`, the playback configuration, and the whole policy (`IsAdministrator`, parental rating and schedules, allowed and blocked libraries, devices and tags, `InvalidLoginAttemptCount`, `LoginAttemptsBeforeLockout`, …) | `UserManager.cs:411-494` (`GetUserDto`) |
| A signed-in user who is **not** an administrator can list **every** account, hidden ones and administrators included, with the same full policy: `GET /Users` needs only `[Authorize]` and passes no filter | `UserController.cs:91-100`; verified on the throwaway server (2.4) |

### 2.2 "Hide from sign-in screens" (`IsHidden`)

| Fact | Source |
|---|---|
| A policy flag, written only with `POST /Users/{id}/Policy`, which requires an administrator (`RequiresElevation`) | `UserController.cs:433-478`; `UserManager.cs:803`, `:834` |
| A person cannot change it for themselves: what a user may write about their own account is the name and the configuration (`POST /Users`, `POST /Users/Configuration`), nothing in the policy, and nothing in the configuration affects the public list | `UserController.cs:372-401`, `:488-511`; `Jellyfin.Api/Helpers/RequestHelpers.cs:94-112` |
| **Every new account starts hidden:** the default permissions set `IsHidden` true, for `POST /Users/New` (our admin panel's Add user, Wizarr, the registration plan) and for the first administrator Jellyfin creates for its startup wizard | `Jellyfin.Data/UserEntityExtensions.cs:170-174`; `UserManager.cs:280-290`, `:700-727`; verified: on both throwaway servers all 3 accounts, the administrator included, are hidden and `/Users/Public` answers an empty list |
| `UserPolicy`'s constructor also defaults `IsHidden` to true, so a policy written without the field hides the person | `MediaBrowser.Model/Users/UserPolicy.cs:16-18` |
| The registration plan keeps new accounts hidden as a fixed safety value at approval, and its Approve dialog says so | [registration-plan.md](registration-plan.md) 6.4, 6.5 step 4 |

**What our admin panel offers today** (read only): a per-person switch "Hide from sign-in screens" (`src/features/admin/users/UserPage.tsx:271`), a "Hidden on sign-in screens" tag and a "hidden" filter in the user list (`UsersPage.tsx:250-256`, `usersModel.ts:5`, `:46`). No bulk action, and no view of what a visitor sees. Its Add user dialog leaves `IsHidden` at Jellyfin's default (`src/features/admin/api/users.ts:110-125`), so people it creates are hidden.

### 2.3 Local or remote: how Jellyfin decides

- **The address** is `HttpContext.Connection.RemoteIpAddress`, IPv4-mapped addresses unwrapped; missing means loopback (`MediaBrowser.Common/Extensions/HttpContextExtensions.cs:28-39`).
- **Forwarded headers** run first in the pipeline (`Jellyfin.Server/Startup.cs:160`, before authentication at `:209` and the IP access check at `:215`). With **Known proxies empty**, Jellyfin turns them off completely (`ForwardedHeaders.None`): `X-Forwarded-For` is ignored and the address is the TCP peer, that is, the reverse proxy (`Jellyfin.Server/Extensions/ApiServiceCollectionExtensions.cs:169-191`). With Known proxies set, `X-Forwarded-For` is honoured from those addresses (`:282-327`); Jellyfin does not clear ASP.NET's default trust of the loopback addresses in that case (ASP.NET's defaults, not re-read here).
- **Known proxies are read once, at start:** the options are built from the network configuration passed in at start-up (`Startup.cs:69`, `ApiServiceCollectionExtensions.cs:114-122`). From the source, a change needs a Jellyfin restart (not tested).
- **Local** means: a loopback address always, whatever the settings; otherwise inside "LAN networks" (`LocalNetworkSubnets`) and not excluded there; with that setting empty, loopback plus the three private IPv4 ranges (10/8, 172.16/12, 192.168/16), and with IPv6 on also the IPv6 loopback, site-local and unique-local ranges (`src/Jellyfin.Networking/Manager/NetworkManager.cs:942-986`, `:310-351`; `MediaBrowser.Common/Net/NetworkConstants.cs:44-59`). LAN networks apply without a restart (`NetworkManager.cs:589-595`, `:602-610`).
- **The server-wide "Allow remote connections"** only blocks addresses that are not local, with a 503 (`Jellyfin.Api/Middleware/IpBasedAccessValidationMiddleware.cs:36-61`, `NetworkManager.cs:693-729`).

So with a reverse proxy on the same PC (the setup here) and Known proxies empty, Jellyfin sees every visitor at the proxy's loopback address: **everyone is local**. The network filter of `/Users/Public`, the per-person "Allow remote connections", the forgot-password "local only" rule and the server-wide remote switch then do nothing for internet visitors. Even when Known proxies are set right, the filter only drops people with remote access off; it never gives "the list only at home".

### 2.4 Checked on the throwaway servers

Both run 10.11.11 with Known proxies empty and LAN networks empty (their `network.xml`), reached from this PC through Docker's port publishing. Requests and results:

| Request | Result |
|---|---|
| anonymous `GET /Users/Public`, with the app's kind of `Authorization` header (no token), on each server | 200, 0 people (all 3 accounts are hidden) |
| the same with `X-Forwarded-For: 203.0.113.7` (a public documentation address) | 200, 0 people |
| the same with no `Authorization` header at all | 200, 0 people |
| `GET /Users` with the instance's API key: totals | 3 accounts, 3 hidden (1 of them the administrator), 0 disabled, 0 with remote access off |
| `GET /Sessions` with the API key: the address class of every recorded session | all in a private range (60 on one server, 8 on the other); none loopback, none public |
| sign-in of the test user on the admin instance with `X-Forwarded-For: 203.0.113.7`, then the session's `RemoteEndPoint` | a private address, **not** the forwarded one: the header was ignored, and by the rules in 2.3 the caller counted as local. Signed out at once (`POST /Sessions/Logout` 204; the token then answered 401) |
| `GET /Users` as that (non-administrator) test user | 200: all 3 accounts, the hidden ones and the administrator included, each with its full policy; `?isHidden=false` gave 0 |

The live server was asked once, anonymously, with and without the forwarded header; the answers were the same. That cannot settle the question there: an equal answer is expected either way unless some listed person has remote access off. Its Known proxies setting was not read (section 8, question 6).

**Our own server** does not proxy Jellyfin: browsers call Jellyfin's public address directly (`src/api/session.ts:306-313` builds the call from the server's URL; `server/app.ts` serves only the app, `/config.json` and the Seerr proxy). So it cannot filter `/Users/Public`, and what Jellyfin sees is decided between the reverse proxy and Jellyfin. The unmerged experiment that routes the API through our server (`perf/exotic`, `server/jellyfinProxy.ts`, DECISIONS Q-55) appends the client to `X-Forwarded-For` correctly, but Jellyfin would still see our server's loopback address unless that address is a known proxy.

### 2.5 Where else names show

- **Jellyfin's own web interface** lists the same `/Users/Public` answer on its sign-in page, at the same public address (its known behaviour; not re-read for this plan). So does every Jellyfin app that shows "who's watching".
- **Any signed-in person** can list every account through `GET /Users` (2.1). Hiding is a sign-in-screen feature, as its name says, not privacy between members.
- **Sign-in answers:** a disabled account says so to any password, which confirms the name exists (registration plan 3.4).
- **Pictures** load anonymously by user id (`/Users/{id}/Images/Primary`, which the page already uses before sign-in); the id is a random 128-bit value, so this reveals nothing without the list.

### 2.6 Upstream Wholphin

`SwitchUserViewModel.getUsers` lists the users saved in the app's database ("known") and then `getPublicUsers()` minus the known ones, through an API object without a token (`W/ui/setup/SwitchUserViewModel.kt:264-301`; `JellyfinUserAndImage.known`, `:331-335`). No setting limits it. A mode other than `everyone` is a web-only addition (for DEVIATIONS).

### 2.7 The web app today

- `getPublicUsers(server)`: anonymous, through `jellyfin.createApi(server.url)` (`src/api/session.ts:306-313`).
- The sign-in page asks `/Users/Public`, then `/System/Info/Public` for the version message; either failing shows the error state (`src/features/setup/SwitchUserScreen.tsx:96-106` on `main`).
- The list is "saved here first, then public people not saved here", upstream's order; a saved person's picture follows the public tag (`SwitchUserScreen.tsx:139-158` on `main`). Being moved into `useSignInPeople(server)` → `{ people, query }` with `mergeSignInPeople(saved, publicUsers)` in `src/features/setup/signInPeople.ts` (in progress).
- A public person with `HasPassword` false is signed in with an empty password at a press, without the dialog: a web addition at the owner's request (`SwitchUserScreen.tsx:224-251` on `main`; `asksForSecret` in `signInPeople.ts`).
- `/config.json` is read once at start (`src/api/config.ts`, `AppConfig`: `serverUrl`, `serverName`, `seerrProxyPath`), built by our server from `dist/config.json` plus its environment (`server/app.ts:11-28`).

## 3. Options compared

"Really hidden" means: hidden from someone who calls Jellyfin's API or opens Jellyfin's own web interface, not only from our page.

| Option | What it does | Really hidden? | New accounts appear among the circles? | Effort |
|---|---|---|---|---|
| A. **Hide in Jellyfin** (`IsHidden`), per person or everyone at once | the owner flips the existing switch, or a new "Hide everyone" action | **yes**, from strangers in every app; not from signed-in members (`GET /Users`) | no (hidden from birth); only on devices where they signed in | 1 day for the bulk action and a "what visitors see" view |
| B. **Saved on this device** (Netflix-style) in our page | `useSignInPeople` stops calling `/Users/Public`; circles only for people who signed in on this browser | **no** on its own (Jellyfin and its web interface still list everyone); **yes** combined with A | on the device where they finish sign-up or first sign in | 0.75 day |
| C. **"Hide me"** requested by the person | Settings switch → request in our server's queue (person's own token) → the owner's admin panel applies `IsHidden` | yes, once applied | n/a (already hidden); they can ask to be shown | 1.5 days |
| D. **Home network only**, Jellyfin's filter | — | **not possible**: the filter is per person (remote access off), and behind the proxy everyone looks local (2.3, 2.4) | — | — |
| D2. Home network only, a rule in the reverse proxy | the proxy answers `[]` to `/Users/Public` for everything coming through it; apps at home that use Jellyfin's LAN address still get the list | yes, for everything through the proxy | as Jellyfin decides (hidden from birth) | owner's change to the live proxy; no code |
| D3. Home network only, our server | part of the household list (E) with the gate "home" | yes for that list, if A hides everyone | if they join the list | in E |
| E. **Household list** in our server | people opt in; served only to devices that pass the gate: someone signed in here, a passcode, or the home network | **yes** for the list, provided A hides everyone in Jellyfin | only if they tick "Show me" (at the end of sign-up or in Settings), or the owner adds them | about 6 days |
| F. **Passcode only in the page** | the page asks a code before showing `/Users/Public` | **no**: the list stays one request away | as today | 0.5 day, not recommended |
| G. **Nobody** | no circles at all, only the name-and-password form | as B: real only with A | never | in B's work |
| H. **Fix Known proxies** in Jellyfin | Jellyfin sees real addresses | does not hide the list; makes the per-person remote switch and forgot-password rule work | — | owner's setting + restart |

## 4. Recommended design

### 4.1 Step 1: hide in Jellyfin, show the people saved on this device

1. **In Jellyfin:** every account hidden from sign-in screens (option A). The admin panel gets a **"Sign-in screen"** section (4.4) with "Hide everyone"; new accounts are hidden already.
2. **On our site:** the mode `saved` (option B). The page shows circles only for people saved in this browser, plus **"Another account"** (name and password, Quick Connect first when the server has it). The family TV keeps the circles of everyone who signed in on it; a PIN keeps a shared profile quick (`ProfileProtectionDialog.tsx`, `SetPinFlow.tsx`).
3. **Everywhere else:** Jellyfin's own web interface and the TV apps show their name-and-password forms to new devices. That is the price of real hiding, and the reason it is the owner's call (question 1).

Together this hides names, pictures, the "no password" marker, the administrator flag and the last sign-in times from every stranger, in every app, with no new server code.

### 4.2 The mode

| Value | The page shows | Calls `/Users/Public` |
|---|---|---|
| `everyone` (default, upstream behaviour) | saved here, then Jellyfin's public list | yes |
| `saved` (recommended here) | saved here only | **no** |
| `nobody` | no circles; the form only. For a shared or public computer; how sign-out treats people saved there (suggested: forget them) is the builder's decision | no |
| `household` (step 2) | saved here, then the household list when the gate passes | no |

**Where it lives**, in order of precedence:

1. **The shared settings store** (`DATA_DIR`, `/wh-api/`, versioned writes, the administrator check: registration plan 6.3, 6.8): one small `site.json` `{ version, signInPeople }`, written from the admin panel. Available once the registration work has built the store.
2. **The server's environment**, `SIGN_IN_PEOPLE=everyone|saved|nobody`, read by `server/config.ts`.
3. `dist/config.json` (`signInPeople`), for deployments without our server.
4. Otherwise `everyone`.

Our server merges 1 to 3 into the public `/config.json` (`buildClientConfig`), so the app knows the mode at start without another request, before anyone signs in. `AppConfig` gains `signInPeople`; `loadAppConfig` accepts only the known values and falls back to `everyone`. A change takes effect at the next page load. The value is not secret: it says only how the page behaves.

Why not only the environment: the owner should be able to switch it in the admin panel without editing a file and restarting. Why not only the store: the store needs `DATA_DIR`, which a plain deployment may not have, and step 1 should not wait for the registration server.

### 4.3 `useSignInPeople` per mode

All of it inside the hook and `signInPeople.ts`; the page does not change:

- The query key gains the mode: `['setup', serverId, 'users', mode]`.
- `everyone`: today's two calls and `mergeSignInPeople(saved, publicUsers)`.
- `saved`: only `GET /System/Info/Public` (the version message stays); `mergeSignInPeople(saved, [])`. No anonymous list ever reaches the browser. Consequences: a saved person's picture keeps the tag from their last sign-in (refreshed by `GET /Users/Me` at each sign-in), and the one-press sign-in of accounts without a password no longer applies (it relied on the public `HasPassword`); such a person types the name and an empty password once, then stays saved.
- `nobody`: `people` is empty; the page opens on the form.
- `household`: the household list (4.7) takes the place of `publicUsers` in the same merge; its rows carry id, name and picture tag, never `HasPassword`.

A unit test per mode on the pure part (`signInPeople.ts`), and one that `saved` and `nobody` never call `getPublicUsers`.

### 4.4 Admin panel: "Sign-in screen"

A section on the Users page (designer's mockup first):

- **What visitors see now:** the admin panel calls `/Users/Public` anonymously from the owner's browser and shows the count and the circles, each marked "no password" when `HasPassword` is false. One line: "Every app that connects to your server shows these people to anyone, before sign-in."
- **"Hide everyone from sign-in screens":** for each listed person, a fresh policy read and `IsHidden` true through the panel's existing `updateConfig` (one at a time, with progress and a result list). A confirm dialog says what changes for other apps (4.1 step 3).
- **The per-person switch** stays on the person's page; the list gains a "Shown on sign-in screens" filter, the opposite of today's "hidden" filter, and the tag shows for administrators too (today "Administrator" wins over "Hidden", `UsersPage.tsx:250-256`).
- **The mode** (4.2), once the store exists; until then the section says which mode the site runs and that it is set in the server's configuration.
- **Passwordless accounts** get a warning in this section whatever the mode: hiding takes away the advertisement, not the risk (section 5).

### 4.5 Sign-ups

New accounts are hidden in Jellyfin from birth, and the registration plan keeps them so. They appear among the circles on the device where the person finishes (the finish step signs them in, so they become saved there), and nowhere else unless:

- `everyone`: the owner un-hides them, or they ask to be shown (4.6);
- `household`: they tick **"Show me on this site's sign-in screen"** at the finish step (default chosen by the owner, question 5); the finish step has their fresh token, so no owner click is needed.

The Approve dialog's note ("new accounts are hidden from the sign-in screen's list of people") stays true in every mode.

### 4.6 Optional: "Hide me" for the mode `everyone`

Only worth building if the owner keeps Jellyfin's list (mode `everyone`) and wants people to choose for themselves.

- Settings gets **"Show me on the sign-in screen"**, read from the person's own `Policy.IsHidden` (`GET /Users/Me` returns it).
- Changing it sends `POST /wh-api/people/visibility { hidden }` with the person's own token; our server checks it with `GET /Users/Me` (token alone, as in registration plan 6.8 and the reset plan's user-token check) and keeps one row per person, the newest wish winning. Nothing reaches Jellyfin from our server: it holds no administrator key.
- The admin panel, while open (it already asks for the approval count every minute), applies **hide** wishes on its own (fresh read, `IsHidden` true, write, mark done): hiding oneself is harmless. **Show** wishes wait in the "Waiting for approval" list for one click (question 5).
- Until applied, the person's Settings says "Waiting for the owner".

### 4.7 Step 2 (later): the household list

For "circles on the family TV for people who never signed in there", without showing anyone to strangers. Jellyfin keeps everyone hidden; the list lives in our server.

- **Store:** `people.json` in `DATA_DIR`: `{ version, gate, passcodeHash?, homeNetworks[], people: [{ userId, name, imageTag, addedBy: self | owner, at }] }`.
- **Joining:** the person's own token: `PUT /wh-api/people/me { shown }`; our server takes id, name and picture tag from `GET /Users/Me`, so nobody can add someone else. The app refreshes the row after each sign-in of a listed person (names and pictures change). The owner can add or remove anyone from the admin panel.
- **Reading:** `POST /wh-api/people/list` answers the people when the gate passes and `[]` otherwise, in the same shape and time, so a failed gate reveals nothing. Gates, the owner's choice:
  - **`signedIn` (Netflix-like):** the request carries a valid token of any member saved on this device (checked with `GET /Users/Me`). A new device shows nothing until one person signs in; from then on it shows the household.
  - **`passcode`:** `POST /wh-api/people/pass { passcode }` checks a code stored as a slow hash (scrypt), 5 tries per address per 15 minutes, and answers a random device pass kept in the browser for 90 days; changing the code ends every pass.
  - **`home`:** the caller's address, read as the right-most `X-Forwarded-For` entry (the one the reverse proxy added; registration plan 7.2), lies in a private range or in the owner's listed home networks. Fragile: a phone on mobile data, IPv6, and how the home router handles a visit to the public address from inside can all make a home device look outside. The admin panel shows "this device counts as home: yes or no" to test it.
- **Accounts deleted in Jellyfin** stay in the list until the admin panel prunes rows whose id no longer exists (it can see all users).
- Same limits, logging and data rules as the registration plan (7.2, 7.5): no addresses on disk.

## 5. Security model: what is really hidden

| Measure | Strangers on our site | Jellyfin's web interface and apps | Anyone calling the API | Signed-in members |
|---|---|---|---|---|
| A. Hidden in Jellyfin | hidden | hidden | hidden | **visible** (`GET /Users`) |
| B. `saved` alone | hidden | visible | visible | visible |
| A + B (step 1) | hidden | hidden | hidden | visible |
| F. passcode in the page only | hidden | visible | visible | visible |
| A + E (step 2) | hidden unless the gate passes | hidden | the list only through the gate | visible |
| D2. proxy rule | hidden | hidden through the proxy | hidden through the proxy, visible on the LAN address | visible |

What no option changes:

- **Hidden is not protected.** An account is as safe as its password. A hidden account without a password still opens for anyone who guesses the name; and with everyone looking local to Jellyfin (2.3), its per-person "Allow remote connections" switch does not stop an internet visitor either. Passwords, or a device PIN on the family TV (reset plan, idea 6), are the protection.
- **Names can be guessed** at the sign-in form: a disabled account says so, and wrong passwords count towards a lockout (registration plan 3.4).
- **Members see each other.** Any signed-in person can list every account with its policy (2.1, verified). That is Jellyfin's design.
- **The household list's gate** guards names and pictures only, not accounts. A leaked passcode shows the list to its holder; changing the code ends every device pass.

What step 1 removes from public view besides the names: who has no password, who is an administrator, when each person last signed in and watched, parental limits and library access (2.1).

## 6. Noticed outside the scope (not acted on)

- **Known proxies on the live Jellyfin.** If empty, Jellyfin treats every internet visitor as local (2.3, 2.4): the per-person "Allow remote connections", the forgot-password "local only" rule, remote bitrate limits and the remote IP filter do nothing for them. The fix is listing the reverse proxy's address under Networking → Known proxies and restarting Jellyfin; owner's decision (question 6). Not read; not changed.
- **The admin panel's Network page** marks Known proxies as taking effect without a restart (`src/features/admin/network/networkModel.ts:31`); Jellyfin's source reads them once at start (2.3). From the source; not tested on a server.
- **`/Users/Public` returns each listed person's whole policy and configuration** to anonymous callers (2.1). Worth reporting upstream if not already known.

## 7. Split of work and estimate

**Step 1** (no dependency on the registration server, except the last row):

| Who | Work | Agent-days |
|---|---|---|
| Backend / authentication developer | `SIGN_IN_PEOPLE` in `server/config.ts` and `/config.json`; `signInPeople` in `AppConfig`; the modes in `useSignInPeople` and `signInPeople.ts`; unit tests | 0.75 |
| Admin panel developer | "Sign-in screen" section: what visitors see, "Hide everyone" with progress, the "Shown on sign-in screens" filter and tag, the passwordless warning | 1 |
| Designer | the sign-in page on a device with nobody saved (now the usual first view on a new device), phone and desktop, Hebrew and English; the admin section | 0.5 |
| Tests | end to end on a throwaway server: show one test person temporarily, `everyone` lists them, `saved` makes no `/Users/Public` call, "Hide everyone" hides and the person is shown again afterwards | 0.5 |
| Backend + admin panel developers, once the shared store exists | `site.json` with the mode, merged into `/config.json`; the mode picker in the section | 0.5 |
| **Total** | | **about 3** |

**Optional, "Hide me" (4.6):** server route with the user-token check 0.5, Settings switch 0.25, admin panel auto-apply and approval rows 0.5, tests 0.25: **about 1.5**.

**Step 2, household list (4.7):** server store, routes, gates, passcode, limits and tests 2; app (hook source, passcode screen, Settings switch, finish-step tick) 1.5; admin panel (list editor, gate, passcode, home test) 1; designer 0.5; end-to-end tests and security review 1: **about 6**.

Order: owner decisions → step 1 → only then, if the owner misses circles on shared screens, step 2.

## 8. Questions for the owner

1. **Hide everyone in Jellyfin?** Strangers then see no names in any app; on a new device every app asks for the name (and password or the phone code).
2. **Which mode for this site:** everyone (as now), **saved on this device** (suggested), or nobody?
3. Is **"saved on this device"** enough for the family TV, or should people who never signed in there also have a circle (step 2)?
4. If step 2: who may see the household list: **any device where a family member is signed in** (Netflix-like), devices that typed a **household passcode**, or **only at home**?
5. Should people **choose for themselves** whether they are shown? If yes: should "show me" need your click, and should "Show me" be ticked by default at the end of sign-up?
6. May we **look at** Jellyfin's Networking → Known proxies on the live server? If it is empty, Jellyfin treats every visitor as being at home (section 6). Changing it needs your yes and a Jellyfin restart.
7. **Accounts without a password:** hidden or not, anyone who knows the name can enter. Give them passwords and use the device PIN on the family TV instead?

### The owner's answers (2026-12-08)

- **The site setting stays "everyone", as today.** The owner does not like any of the options offered (hide everyone in Jellyfin with "saved on this device", everyone, or nobody), so the question stays open for a better idea. Nothing is built.
- **Family TV:** "saved on this device" would be enough for now. The household list (step 2) is not wanted for now.
- **Accounts without a password:** left as they are. The owner decides per person.
- **New accounts from sign-up** stay hidden in Jellyfin (the approval sets that) until the question is settled.

## 9. Sources

- Jellyfin server `v10.11.11`: `Jellyfin.Api/Controllers/UserController.cs` (GetUsers, GetPublicUsers, UpdateUser, UpdateUserPolicy, UpdateUserConfiguration, Get); `Jellyfin.Api/Auth/CustomAuthenticationHandler.cs`; `Jellyfin.Api/Extensions/ClaimsPrincipalExtensions.cs`; `Jellyfin.Api/Helpers/RequestHelpers.cs`; `Jellyfin.Api/Middleware/IpBasedAccessValidationMiddleware.cs`; `Jellyfin.Server/Startup.cs`; `Jellyfin.Server/Extensions/ApiServiceCollectionExtensions.cs`; `MediaBrowser.Common/Extensions/HttpContextExtensions.cs`; `MediaBrowser.Common/Net/NetworkConstants.cs`; `src/Jellyfin.Networking/Manager/NetworkManager.cs`; `Jellyfin.Server.Implementations/Users/UserManager.cs`; `Jellyfin.Server.Implementations/Devices/DeviceManager.cs`; `Emby.Server.Implementations/Session/SessionManager.cs` (Logout); `Jellyfin.Data/UserEntityExtensions.cs`; `MediaBrowser.Model/Users/UserPolicy.cs`.
- Upstream Wholphin: `W/ui/setup/SwitchUserViewModel.kt`.
- The throwaway servers' `network.xml` (both instances) and the requests in 2.4.
- [registration-plan.md](registration-plan.md), [password-reset-plan.md](password-reset-plan.md), [../settings/default-settings-research.md](../settings/default-settings-research.md), [../admin/api-inventory.md](../admin/api-inventory.md).
- This repository: `src/api/session.ts`, `src/api/config.ts`, `src/features/setup/SwitchUserScreen.tsx`, `useSignInPeople.ts`, `signInPeople.ts`, `src/features/admin/users/UserPage.tsx`, `UsersPage.tsx`, `usersModel.ts`, `src/features/admin/api/users.ts`, `src/features/admin/network/networkModel.ts`, `server/app.ts`, `server/config.ts`; branch `perf/exotic`: `server/jellyfinProxy.ts`.
