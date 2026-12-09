<!-- Research and plan for "Forgot my password" with owner approval: what Jellyfin 10.11 offers, the main flow on top of the registration machinery, easier and more individual ideas ranked, the security model against impersonation, the split of work and the owner's questions. -->

# Forgot password: research and plan

Status: research and plan only (2026-12-08). No code. Nothing on a live service was read or changed; Jellyfin facts come from its source at tag `v10.11.11` (commit `1fbd873`), as in [registration-plan.md](registration-plan.md), whose machinery this plan reuses (sections 6.3 to 6.9 there: the store, the queue, tickets, the lease, the mock). The owner's short version is [password-reset-for-owner.md](password-reset-for-owner.md).

## 1. Summary

- **Jellyfin's own "forgot password" does not fit.** It writes a PIN into a file on the server, only for requests that look local, and then makes the PIN itself the new password. The administrator must read the file on the server PC. Its "reset password" button makes an account **passwordless** (section 2).
- **The hard limit:** in Jellyfin only an administrator, or someone who knows the current password, can set a password. Our server holds no administrator key (registration plan, section 3.5 and 7.3), so **every real reset ends with the owner's click** in the admin panel. "Self-service" ideas therefore become evidence shown to the owner, not automatic resets.
- **Recommendation, in two layers:**
  1. **"Sign in with your phone" first.** The forgot screen first offers Quick Connect: a person still signed in on any device approves the new device with a 6-digit code. No reset, no owner, nothing new to secure. The app already has both halves.
  2. **An owner-approved reset** through the same "Waiting for approval" list as sign-ups, marked as a reset. The person asks from the device in front of them; the owner checks who it is and approves; the admin panel sets a one-time password; the asking device (or a WhatsApp link) sets the new password, exactly like the sign-up finish step.
- **Against impersonation**, the request carries three kinds of evidence for the owner: a **phone code** the person reads aloud when the owner calls (it proves the owner is talking to whoever holds that device), whether **this device has signed in as that person before** (Jellyfin's device list), and an optional **"Was this you?"** answer from the person's other signed-in devices.
- **Cost:** about 7 agent-days on top of the registration server (section 8).

## 2. What Jellyfin 10.11 offers

### 2.1 The built-in forgot-password PIN

| Fact | Source |
|---|---|
| `POST /Users/ForgotPassword { EnteredUsername }` is anonymous. A request counts as local when `HttpContext.IsLocal()` or the address is in the server's local networks; a remote request is logged as a warning | `Jellyfin.Api/Controllers/UserController.cs:562-578` |
| Only for an existing user **and** a local request, the default provider writes `passwordreset<MD5 of the upper-cased name>.json` into the server's data folder, holding the name and a PIN of 4 random bytes as hex (`AB-CD-EF-12`), valid 30 minutes | `Jellyfin.Server.Implementations/Users/DefaultPasswordResetProvider.cs` |
| The answer is always `{ Action: "PinCode", PinExpirationDate, PinFile }`, whether or not the user exists or a file was written. The other actions are marked obsolete: "Returning different actions represents a security concern." | same; `MediaBrowser.Model/Users/ForgotPasswordResult.cs`, `ForgotPasswordAction.cs` |
| **`PinFile` is the full path of that file on the server**, so any anonymous caller learns where Jellyfin keeps its data on disk | same |
| `POST /Users/ForgotPassword/Pin { Pin }` is anonymous; it reads every pending file, and for the one whose PIN matches (dashes ignored) **sets that user's password to the PIN as typed** and deletes the file. No attempt limit | `DefaultPasswordResetProvider.cs`, `UserController.cs:586-592` |
| A reset does not undo a lockout: a user disabled after too many wrong passwords stays disabled | `UserManager.cs:383-407` (password change touches only the password) |

So for someone outside the home: either nothing happens (the request is not local), or, behind a reverse proxy that Jellyfin does not recognise, every visitor looks local and a file is written for each request, which the administrator must then find on the server PC and read out. Neither is a usable flow for this server.

### 2.2 The administrator sets or removes a password

- `POST /Users/Password?userId=` with `{ NewPw }`: an administrator sets a new password without the current one (`UserController.cs:268-315`).
- With `{ ResetPassword: true }` instead, Jellyfin calls `ResetPassword`, which is `ChangePassword(userId, "")`: **the account becomes passwordless**, and anyone who knows the name can sign in with an empty password until a new one is set. Only administrator accounts are protected from this (`UserManager.cs:377-398`). Jellyfin's dashboard button "Reset password" does exactly this. A reset flow must never use it.
- Either way Jellyfin revokes every token of that user except the caller's (the administrator's), so **the person is signed out on all their devices**.
- Unlocking a locked-out account is a separate policy write: `IsDisabled` false and `InvalidLoginAttemptCount` 0 (`UserManager.cs:810-860`). Jellyfin does not record *why* an account is disabled, so "locked out by wrong passwords" and "disabled by the owner" look the same.

### 2.3 Quick Connect

- The new device shows a 6-digit code (`POST /QuickConnect/Initiate`); a signed-in session of the same user approves it (`POST /QuickConnect/Authorize?code=`); the new device then gets its own token without any password. Requests expire after 10 minutes. An administrator may approve a code for any user (`QuickConnectController.cs:112-128`, `RequestHelpers.cs:67-84`).
- It works only when the server setting `QuickConnectAvailable` is on.
- **The app already has both halves:** the sign-in dialog shows a Quick Connect code (`src/features/setup/LoginDialog.tsx`), and Settings has "Quick Connect" to approve another device's code (`src/features/settings/QuickConnectPreference.tsx`, a port of upstream).
- Its limit: the person must still be signed in somewhere. It signs a device in; it does not change the forgotten password.

### 2.4 What an administrator can see about a person

- The user: `LastLoginDate`, `LastActivityDate`, `HasPassword`, `Policy.IsDisabled`, `Policy.IsAdministrator` (`GET /Users/{id}`).
- Their devices: `GET /Devices?userId=` (administrators only): device id, name, app, last user, last activity ([../admin/api-inventory.md](../admin/api-inventory.md)).
- Their sessions: `GET /Sessions` (administrators see everyone's, with the remote address).
- Our app sends one device id per browser, kept in `localStorage` (`wholphin.deviceId`, `src/api/session.ts`), the same id Jellyfin then lists among that person's devices.

### 2.5 Upstream Wholphin

The TV app has no "forgot password". Everything here is a web-only addition (for DEVIATIONS).

## 3. Options compared

| Option | Verdict |
|---|---|
| Jellyfin's PIN file | no: needs the server PC, only "local" requests, and turns the PIN into the password |
| Email reset link | only for the few people with an email; it still needs the owner's click (no administrator key on our server), so it is a delivery channel of the main flow, not a flow of its own |
| **Quick Connect first** | **yes**: instant, built in, no new risk; covers "I forgot, but my phone is still signed in" |
| **Owner-approved reset** (main flow) | **yes**: reuses the sign-up machinery, works without email, owner stays in control |
| Fully automatic self-service (recovery code or another device resets the password with no owner) | no, for now: it needs a Jellyfin administrator credential on our internet-facing server (registration plan 3.5, 7.6). Revisit only if a narrowly scoped server plugin is ever written |

## 4. The main flow

### 4.1 Where it starts

- In the sign-in dialog, under the password box: **"Forgot password?"** (a real link, reachable by Tab and by the arrow keys).
- On a person's circle in the user list: the circle's menu (right-click, long press, or the visible "more" button on touch) gets **"Forgot password?"**, with the name filled in.
- When Jellyfin answers that the account is disabled, the error adds "Ask the owner to unlock it", which opens the same flow.

### 4.2 The first screen: try the phone first

Two choices, the first one larger:

1. **"Signed in on another device? Use it to sign in here."** Opens the existing Quick Connect mode of the sign-in dialog with a one-line instruction: on the phone, Settings → Quick Connect → type this code. Shown only when the server has Quick Connect on.
2. **"Ask the owner for a new password."** Opens the request form.

### 4.3 The request

| Field | Rule |
|---|---|
| Username | prefilled from the circle, or typed; any text that passes the username rule (registration plan 6.2) |
| "Who are you, and how can the owner reach you?" | required, up to 300 characters ("Dana, call me on my usual number") |
| Note | optional |
| sent automatically | the language in use, this browser's device id and a readable device name ("Edge on Windows", the same text the app already gives Jellyfin), honeypot, bot check |

One line under the form says what is sent and why: "We also send this device's name so the owner can see whether you have used it before."

The answer is always the same: a ticket (kept in this browser) and a **phone code**, six digits shown in large type: "If the owner calls you, read them this code." Nothing in the answer depends on whether the name exists.

### 4.4 Waiting on the device

The page shows the phone code, "Waiting for the owner", checks every minute while open, and offers "Cancel request". On approval it turns into "Choose a new password" (4.7). On rejection: "The owner did not approve this request", the same for every reason, including a name that does not exist.

### 4.5 The owner's side

Same "Waiting for approval" list as sign-ups; reset rows carry a key icon and "Password reset". The row opens a check panel:

| Shown | From |
|---|---|
| The account: found or "no account with this name"; administrator accounts are refused in this flow; disabled or locked out | the admin panel's user list |
| Last sign-in and last activity | `GET /Users/{id}` |
| **This device before:** "Yes: Living-room TV, last used 2 days ago" or "No, a device never seen with this account" | the request's device id against `GET /Devices?userId=` |
| **Phone code:** a box to type the six digits the person reads out; "Matches" or "Does not match" (5 tries, then the request is locked as suspicious) | our server |
| **"Was this you?"** from the person's signed-in devices: "Yes, from Dana's phone" / "No: not me" / no answer | section 5, idea 4 |
| Other open reset requests for the same name | our server |
| The note, the time, the language | the request |

A one-line summary on top: **"Strong"** (device seen before, or code matched, or confirmed from a signed-in device) or **"Weak: check by phone"**. Actions: **Approve**, **Reject**, **"Not them"** (reject, keep the record marked, and warn the person's signed-in devices), **Copy link** (send the reset by WhatsApp instead of to the asking device).

The dialog says before approving: "Their old password stops working and they are signed out on every device."

### 4.6 What approval does

All Jellyfin calls from the admin panel with the owner's token, as for sign-ups:

1. `begin` (the lease), then `progress` with the resolved Jellyfin user id, **before** touching the password, so a closed tab leaves an "unfinished" row.
2. Generate a one-time password in the browser and set it: `POST /Users/Password?userId=` with `{ NewPw }`. Never `ResetPassword: true`.
3. If the account is disabled and the owner ticked "Also unlock": policy write with `IsDisabled` false and `InvalidLoginAttemptCount` 0. The tick is offered only when the account is disabled, with the warning that Jellyfin cannot tell a lockout from a deliberate block.
4. `approve` with the one-time password. The server keeps it encrypted for **24 hours** (shorter than a sign-up's 7 days: the old password is already gone, so a long-lived link would only widen the window).

An "unfinished" reset (lease ran out after step 1): **Finish** sets a fresh one-time password and approves; **Remove** puts the request back to pending with a note that the old password may already have been replaced.

### 4.7 The person finishes

The registration plan's finish step, unchanged: `claim` with the ticket → sign in with the one-time password → "Choose a new password" (twice, at least 8 characters, `autocomplete="new-password"` so the phone offers to save it) → `POST /Users/Password` with the one-time password as the current one → `done`. Through a WhatsApp link it works the same on any device.

### 4.8 Reusing the sign-up machinery

Same store file and queue, tickets, lease, idempotency, error codes, mock and fixtures. The differences:

| | Sign-up | Reset |
|---|---|---|
| row `kind` | `signup` | `reset` |
| Jellyfin account | created at approval | exists; resolved by name in the admin panel at `begin` |
| one-time password lifetime | 7 days | 24 hours |
| phone code, device id and name, "was this you" answer | no | yes |
| administrator accounts | n/a | refused |
| queue cap | 25 | 10 open resets, counted apart |

New routes under `/wh-api/signup` (the ticket routes `status`, `claim`, `done`, `withdraw` stay as they are):

| Route | Who | Does |
|---|---|---|
| `POST /reset` | anyone | `{ username, note, language, deviceId, deviceName, altcha, website, elapsedMs }` → `{ ticket, phoneCode }`, the same shape for every request |
| `GET /reset/mine` | a signed-in user (their Jellyfin token) | open reset requests for their own name: id, time, device name |
| `POST /reset/{id}/answer` | the same user | `{ answer: "me" \| "not_me" }` |
| `POST /admin/requests/{id}/check-code` | administrator | `{ code }` → `{ match }`; the fifth wrong try locks the request (`codeLocked`) |

Rows gain `kind, deviceId, deviceName, answer (none | me | not_me), codeChecked, codeLocked, openForName`. The server checks a user's token the same way as an administrator's (registration plan 6.8: the token alone, `GET /Users/Me`), without requiring the administrator flag, and matches names the way Jellyfin does (upper-cased). The mock and fixtures gain reset rows in every state.

## 5. Easier and more individual: ideas ranked

Value H/M/L, effort in agent-days on top of section 4, risk = what it adds to an attacker's chances.

| Rank | Idea | What it gives | Value | Effort | Risk |
|---|---|---|---|---|---|
| 1 | **Quick Connect first** on the forgot screen (4.2) | most "forgot it on the new TV" cases solved in a minute, with no owner | H | 0.5 | none new |
| 2 | **Phone code read aloud** (4.3, 4.5) | the owner hears the person, and the code ties that call to the device that asked | H | 0.5 | lowers it |
| 3 | **"Seen this device before"** (4.5) | a strong signal at no cost to the person | H | 0.5 | none (a signal, not proof: a device id is known only to that browser and to administrators) |
| 4 | **"Was this you?" on the person's signed-in devices**: a banner in the app when `GET /reset/mine` returns something; "Yes, it's me" or "No, not me" | the owner gets a confirmation, and the real person learns at once that someone tries to take over the account | M-H | 1.5 | lowers it |
| 5 | **Help saving passwords**: `autocomplete="new-password"` on the finish screens, one line "Let your phone save it" | fewer forgotten passwords | M | 0.25 | none |
| 6 | **Device PIN for shared and kids' profiles**: the app already lets a profile stay signed in on one device behind a PIN (`ProfileProtectionDialog.tsx`, `SetPinFlow.tsx`); the onboarding and the owner's "Add user" dialog suggest it instead of a passwordless account | kids never type a password; the account keeps a strong one nobody needs to remember | M-H | 0.5 | none |
| 7 | **The owner gives a short code instead of a link**: the reset approved, the owner reads 10 characters to the person, who types them on the asking device (for a TV where a WhatsApp link cannot be opened) | works with no messaging app | M | 0.5 | low: 10 characters, 5 tries, 24 hours, bound to the request |
| 8 | **Recovery preference per person**: "If I forget my password: call me / WhatsApp me / email me / approve from my phone", chosen at the end of sign-up or in Settings, shown on the request | the owner knows how to verify each person | M | 1 | low (stored with the person's settings; the settings-sync work gives it a home) |
| 9 | **Recovery codes** shown once at the end of sign-up (and renewable in Settings); entering one marks the request "verified by recovery code" | strong evidence for people who keep them | M-L (many will lose them) | 1.5 | medium: a photographed code helps an attacker; still needs the owner's click |
| 10 | **Email** for the few who have one: the link after approval goes by mail | convenience | L-M | 0.25 once mail exists | low |
| 11 | **"My devices"** in Settings: see and sign out one's own devices | the person cleans up after a lost phone | M | 1.5 | low; `GET /Devices` is administrator-only, so it would rely on `GET /Sessions` (what a non-administrator sees there is unverified) |
| — | Passwordless accounts for kids | **not recommended**: anyone who knows the name signs in; Jellyfin's "remote access off" protects only when it sees real addresses behind the reverse proxy (registration plan section 11). Use idea 6 instead | | | high |
| — | Security questions | **rejected**: guessable, often public, and people forget the answers too | | | high |
| — | Automatic self-service reset | **rejected for now** (section 3): needs an administrator credential on our server | | | high |

## 6. Security

### 6.1 The main risk: someone pretending to be another person

What helps the owner decide, in order of strength:

1. **Contact through a channel you already know.** Call or message the number you have for that person, never one written in the request.
2. **The phone code**: ask them to read it; type it in. A match proves the person you are talking to is at the device that asked.
3. **The device**: a device that has signed in as that person before is a good sign; a never-seen device is not proof of fraud (a new phone) but asks for step 1.
4. **"Was this you?"**: a "No" stops the request; a "Yes" from their own phone is close to proof.
5. **Warning signs**: several requests for the same name, urgency in the note, a request for an account that has been inactive for months.

The panel's summary line (4.5) puts these together, and a "Weak" request has Approve one click further away ("I checked by phone").

### 6.2 Never revealing whether a name exists

- The request answer, the phone code, the waiting page and the rejection text are identical for real and invented names.
- Our server cannot see Jellyfin's users, so its timing is the same for both; the admin panel does the lookup, on the owner's side.
- Per-name counters stay on the server and are shown only to administrators.
- `GET /reset/mine` answers only for the caller's own name, after Jellyfin confirmed the token.

### 6.3 Limits

- `POST /reset`: 3 per address per hour, 10 per day; 10 open resets in all; per name, more than 3 open requests are still accepted (so that a flood cannot block the real person) but flagged.
- Phone code check: 5 tries, then locked.
- Ticket routes as for sign-ups (30 per address per minute). `reset/mine` and `answer`: 30 per minute per token.

### 6.4 Administrator accounts

Refused in this flow (the panel says so; the asker sees the normal answer). An administrator who forgets their own password uses another administrator, or Jellyfin's PIN file on the server PC.

### 6.5 Side effects, said out loud

An approved reset ends the old password and signs the person out everywhere (2.2). That is also a protection: a wrongful reset is noticed at once by the real person. The owner's dialog and the person's finish screen both say it.

### 6.6 Data

As for sign-ups (registration plan 6.3, 7.5): no IP addresses on disk; device id and name kept until 30 days after the decision; the phone code stored as a hash; one-time passwords encrypted and erased on `done` or after 24 hours; log lines carry only the request id.

### 6.7 If our server is compromised

As in the registration plan (7.6), plus: the one-time passwords of approved resets not yet finished (each for 24 hours at most) would let an attacker take over those few accounts. Still no administrator credential to steal.

## 7. Noticed outside the scope (not acted on)

- **Jellyfin's forgot-password answer reveals the server's data folder path** to anyone (`PinFile`). Worth reporting upstream; not ours to fix.
- **Jellyfin's dashboard "Reset password" makes an account passwordless.** On an internet-facing server the owner should set a new password instead. Our admin panel's "Remove password" already warns ("can then sign in without a password, from any device that can reach the server"); its "Add user" dialog allows an empty password with a softer hint, which could get the same warning.

## 8. Split of work and estimate

Assumes the registration server and mock exist (registration plan section 8).

| Who | Work | Agent-days |
|---|---|---|
| Backend / authentication developer | reset kind in the store and routes, phone code, device fields, `reset/mine` and `answer` with the user-token check, limits, mock and fixtures | 2 |
| Backend developer (or the setup screens' builder) | "Forgot password?" entries, the two-choice screen, the request form, the waiting page with the code; the finish screen is reused | 1 |
| Admin panel developer | reset rows, the check panel (device history, user facts, code box, summary line), approve with password set and optional unlock, "Not them", unfinished handling | 1.5 |
| App (settings or shell owner) | the "Was this you?" banner for signed-in users | 0.5 |
| Designer | the person's screens, the check panel, the banner | 1 |
| Tests and review | end to end on a throwaway server (reset, wrong code lock, unknown name looks the same, unlock), security review | 1 |
| **Total** | | **about 7** |

Ideas 5 to 11 are extra, with the efforts in section 5.

## 9. Questions for the owner

1. Is **Quick Connect** switched on in your Jellyfin? It is needed for "sign in with your phone". (Not looked at.)
2. **Phone code:** required for every reset, or only when the device is one the person never used?
3. Should a reset also **unlock** an account locked by wrong passwords: always, or ask each time?
4. How long should a reset link work? (24 hours suggested.)
5. **"Was this you?"** on the person's other devices: wanted?
6. **Kids and shared TVs:** a device PIN on the family TV rather than accounts without a password, OK?
7. **Recovery codes:** wanted, knowing many people lose them?
8. A **per-person recovery choice** (call me, WhatsApp me, email me, my phone approves): wanted?

### The owner's answers (2026-12-08)

The guiding answer: most of the owner's users forget their passwords, so this will happen often, and it must be **as easy as possible**.

1. **Quick Connect is on.** The owner switched it on in Jellyfin's own dashboard (`/QuickConnect/Enabled` answers true). The owner asked that it can also be switched on from Wholphin: the admin panel's Server page already has the switch (`QuickConnectAvailable`). Check that it works on a throwaway server. "Sign in with your phone" is the first step of "Forgot password?".
2. **No phone code for now.** The owner finds it excessive with today's number of users; maybe later. "Used this device before" stays as information for the owner, not as a gate.
3. **A reset always unlocks** an account locked by wrong passwords (the lead's reading of "as easy as possible").
4. **The link works for 7 days** (the lead's reading of "as easy as possible"; the owner may change it).
5. **"Was this you?": not now.**
6. **Kids and the family TV: offer the device PIN, don't force it.** Empty passwords stay allowed (the sign-up answers). The empty-password warning also suggests a PIN for a shared TV.
7. **No recovery codes.**
8. **No per-person recovery choice for now.** The request itself asks how to reach the person. Email for recovery comes later, together with sign-up's switched-off email field.
9. Keep idea 2: the new-password screen is marked up so that phones offer to save the password.
10. The flowchart questions (lockout, the locked message, asking again, expired links) are answered in `registration-plan.md`, "The owner's answers to the flowchart questions"; they hold for resets too.

## 10. Sources

- Jellyfin server `v10.11.11`: `Jellyfin.Api/Controllers/UserController.cs` (ForgotPassword, ForgotPasswordPin, UpdateUserPassword), `QuickConnectController.cs`; `Jellyfin.Api/Helpers/RequestHelpers.cs`; `Jellyfin.Server.Implementations/Users/DefaultPasswordResetProvider.cs`, `UserManager.cs` (ResetPassword, ChangePassword, StartForgotPasswordProcess, RedeemPasswordResetPin, UpdatePolicyAsync), `DefaultAuthenticationProvider.cs`; `MediaBrowser.Model/Users/ForgotPasswordResult.cs`, `ForgotPasswordAction.cs`; `Emby.Server.Implementations/QuickConnect/QuickConnectManager.cs`.
- [../admin/api-inventory.md](../admin/api-inventory.md) (`/Devices`, `/Sessions`, `/Users/ForgotPassword*`).
- [registration-plan.md](registration-plan.md) and [../settings/default-settings-research.md](../settings/default-settings-research.md).
- This repository: `src/features/setup/LoginDialog.tsx`, `ProfileProtectionDialog.tsx`, `SetPinFlow.tsx`, `src/features/settings/QuickConnectPreference.tsx`, `src/api/session.ts`, `src/features/admin/api/users.ts` (`useSetPassword`), `src/i18n/extra/admin/en/users.json`.
