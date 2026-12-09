<!-- Plan for "Someone wants to sign in as you": a new device's Quick Connect request appears on the person's open Wholphin Web pages, where they approve it with their own token. Built 2026-12-08 after security review 4 (the changes are listed under Status). -->

# "Someone wants to sign in as you": plan

Status: **built 2026-12-08**, off unless `QC_POPUP_ENABLED=1`. Jellyfin facts are from 10.11.11, as in [password-reset-plan.md](password-reset-plan.md) section 2.3. The sections below are the plan as reviewed; the build follows security review 4, which changed it as follows:

- **No device text, no code (Q1, Q3).** The announcement carries only `{ userId }` (a circle was pressed) or `{ name }` (typed). Our server names the device from its `User-Agent`, on a closed list: browser (Chrome, Edge, Firefox, Safari, Samsung Internet, Opera, other) × system (Windows, macOS, Linux, Android, iPhone or iPad, ChromeOS, TV, other). The pop-up never shows or holds a code; the person types the one on the device, and Jellyfin's Authorize decides (404 = "doesn't match").
- **Never for administrators (Q2):** the server reads `Policy.IsAdministrator` from `/Users/Me`; the app does not even ask.
- **Matching (Q4):** by id when the device knows it; a typed name is upper-cased one code point at a time, keeping any whose upper case is longer ("ß"), no NFC, no trimming.
- **"On your home network" (Q5)** only when both addresses are private (10/8, 172.16/12, 192.168/16, 127/8, fc00::/7, fe80::/10, ::1; not 100.64/10); otherwise nothing is said about the place.
- **Cross-site guard (Q6):** the sign-up router's Origin/JSON check is now shared (`server/sameOriginJson.ts`) and covers `/wh-api/qc`.
- **Poll checks (Q7):** a user check of its own (id, name, administrator, disabled), cached 60 s for working tokens, at most 500 entries; 20 unknown tokens a minute per /64, then 429 without asking Jellyfin.
- **Logs (Q8):** answered `GET /wh-api/qc/pending` polls are not access-logged; refusals are.
- **Memory (Q9):** at most 500 waiting requests, random ids; the per-person limit counts only after the per-address one.
- **Nuisance (Q10):** two Not me answers in a day pause that person's pop-ups for a day, said quietly in a note and on the Quick Connect page.
- **Open questions answered:** type the code (no shown-code alternative); Not me answers and silently dropped announcements are listed for the owner (`GET /wh-api/qc/activity`, administrators only, memory only, no addresses); the person's other pages say "Approved on another device" or "Not me was pressed on another device".
- **The QR link (security review 7, Q11):** it carries only the page address (`<site>/quick-connect`); the code is always typed from the device in front of the person, and the page fills in nothing from its address. For later, to bring back one tap: the device showing the QR registers a random nonce with our server (never the code), and a phone gets one tap only when both ends are on private addresses.
- **Typed, never suggested (security review 7, Q12):** both code fields have `autocomplete="off"`.
- **The owner's list** keeps Not me answers and dropped announcements under separate caps (100 and 200), so drops cannot push out the Not me records (security review 7).
- **Where the request starts:** "Sign in with your phone" on the reset page (reached by "Forgot your password?" under a circle, or a circle's menu), once Jellyfin has given a code. The pop-up waits while a video or slideshow plays.

## 1. The flow

1. On a new device, a person presses their circle on "Who's watching?" (or types their name under "Another account") and chooses **Quick Connect** there. The device starts Jellyfin Quick Connect as today (`POST /QuickConnect/Initiate`): it shows a 6-digit code and waits.
2. The device also tells **our** server: "a Quick Connect request for name *N*", with the **code** and its own **device name** ("Chrome on Windows", from the user agent, as the reset form does). It never sends the Quick Connect secret.
3. Every Wholphin Web page where *N* is signed in learns of it (section 2). It shows one calm pop-up.
4. **Approve** calls Jellyfin's `POST /QuickConnect/Authorize?code=` from that page, with the person's **own token**. Jellyfin signs the new device in as the approver. Our server holds no administrator key and never calls Authorize itself.
5. **Not me** dismisses it everywhere and slows that requester down (section 3).

What Jellyfin already guarantees: a code expires after 10 minutes; Authorize signs the new device in as *whoever approves*, never as anyone else; a non-administrator can only approve for themselves.

## 2. How pages learn about a request

- **Polling, not a stream:** `GET /wh-api/qc/pending` every 5 s while the page is visible. When the tab is hidden it stops; on becoming visible it asks at once.
  - EventSource cannot send an Authorization header. A token in the address would end up in logs.
  - One request every 5 s per open page is light for our server.
- **Authentication:** the app's own Jellyfin `Authorization` header. The server takes only the token (`tokenFromAuthorization`, as `adminCheck.ts` does) and asks Jellyfin `GET /Users/Me` who it is. The answer (user id, name) is cached 60 s under a SHA-256 of the token, so Jellyfin sees at most one call a minute per open page. A 401 gives the page nothing.
- **Matching:** requests are kept under the target's name, normalised as Jellyfin compares names (NFC, trimmed, upper-cased). This covers hidden people who aren't on the public list, whose id a new device can't know. A page gets only requests for its own name.
- **Answers carry no secrets:** id, code, device name, the time asked, the expiry.
- **Approve, Not me, or expiry:** `DELETE /wh-api/qc/pending/:id` (same authentication; only the target may delete). The other open pages drop it on their next poll.

## 3. Spam and abuse

Names are public, so anyone can ask for anyone. Two dangers: **nuisance** (pop-ups over and over) and **push fatigue** (a stranger hopes the person taps Approve without thinking).

- **Against push fatigue, the main safeguard (recommended):** the pop-up does **not** offer one-tap Approve of a code it shows. It says who asks and from what device, and asks the person to **type the 6-digit code shown on the device they are holding**.
  - A stranger's code is on the stranger's screen, so the person cannot type it by mistake. This is "number matching", the way the big authenticator apps stopped push-fatigue attacks.
  - It is also exactly what Quick Connect asks today, just brought to the person instead of buried in a menu.
  - **Alternative,** if the owner prefers fewer steps: show the code and ask "Does the other device show 482913?" with Approve. Weaker; see open question 1.
- **Limits** (in memory, per server process, using the sign-up limiter `limitKey`, IPv6 by /64):
  - per requester address: 5 announcements an hour;
  - per target name: 3 an hour from all addresses together; beyond that, new ones are dropped silently;
  - **one pending request per target at a time:** a second announcement for the same name while one is pending replaces nothing and is dropped;
  - after **Not me**, that requester address gets nothing through for that name for 1 hour;
  - the requester always gets the same `202 Accepted`, whatever happened. It learns nothing about whether the name exists or whether anyone saw it (no account probing).
- **Input checks:** the code must be 6 digits; the device name is cut to 40 characters, control and bidi characters are stripped, and it is shown as plain text in an isolate; the name is 1 to 64 characters. The body must be under 1 KB.
- **The announcing device is not trusted for anything.** A false code only makes a pop-up that can't be approved: Jellyfin refuses an unknown code.

## 4. What the pop-up shows (designer draws it, en and he)

- **Title:** "Someone wants to sign in as you".
- **The facts:**
  - the device name as the asking device gave it, marked as its own words ("says it is: Chrome on Windows");
  - **when** ("2 minutes ago");
  - from where, coarsely: "on this home network" when our server sees the same address as this page, else "from another network". No geolocation.
- **The action:** "If this is you, type the code shown on that device:" [6-digit field] **Approve**, and **Not me**. Approve is enabled only with 6 digits.
- **Results in words:**
  - right: "That device is now signed in.";
  - wrong: "That code doesn't match. If you're not signing in somewhere right now, press Not me." After 3 wrong codes the pop-up closes as Not me.
- **Calm:** it doesn't cover the page and plays no sound. One at a time. It goes away by itself at expiry.
- **Never** shown on the sign-in page itself, during playback in full screen (it waits until playback controls show), or on a profile that is not the open session.

## 5. Expiry

- Each request expires when its code does: 10 minutes after the announcement. The server forgets it then. The pop-up counts down and disappears.
- Nothing is written to disk. A server restart forgets everything pending, and the new device can simply ask again.

## 6. Limits of this version

- It works only where Wholphin Web is **open and visible**: other Jellyfin apps and closed tabs see nothing. Push (Web Push / notifications) comes later, after this proves itself.
- Jellyfin's own Quick Connect keeps working alongside, unchanged: typing a code in the Quick Connect page is still the way when no pop-up arrives.
- The feature is off unless the server setting `QC_POPUP_ENABLED=1`. The setting goes into `tools/windows/native-lib.mjs` SERVER_KEYS too.

## 7. Build and tests (after the review)

- **Server:** `server/qcPopup/` (store, limits, routes), reusing `tokenFromAuthorization`, `limitKey`, and the same fixed-window limiter. Unit tests with a fake Jellyfin: limits, one-at-a-time, Not me cool-down, expiry, name matching, an unknown or invalid token getting nothing, the requester always getting 202.
- **App:** the announcement from the sign-in page's Quick Connect when a person is chosen; a small polling hook in the shell; the pop-up component (designer's board). Tests: the hook (visible and hidden, backoff on errors) and the pop-up (typing the code, wrong code, expiry).
- **Browser check on 8097:** two headless contexts. One is the test account signed in; the other is a "new device" pressing that circle and starting Quick Connect. Approve, Not me, expiry (a shortened clock in a test build) and the limits. In en and he, desktop and phone.
- **Estimate:** about 2.5 agent-days.

## 8. Open questions

1. **Type the code** (recommended), or one-tap Approve after comparing a shown code?
2. Should "Not me" also tell the owner (a line in the admin panel's activity)?
3. Should the pop-up also show on the person's other open pages *after* it was approved, saying "Approved on another device" for a few seconds? (Proposed: yes, quietly.)
