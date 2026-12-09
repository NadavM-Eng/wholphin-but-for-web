<!-- Plan for safe one-tap QR sign-in: the QR carries a short-lived number our server issued to the device showing it, and a phone gets one tap only when both are on the same home network; elsewhere the code is typed. Built 2026-12-08 as option E (see Status), off unless QC_ONE_TAP. -->

# One-tap QR sign-in, safely: plan

Status: **built 2026-12-08** as option E of [qr-sign-in-research.md](qr-sign-in-research.md), the owner's choice, with security review 8 and its addendum. **Security's code verdict: ready.**

**Switching it on:**
- Set `QC_ONE_TAP=1`, and pin `QC_HOME_INTERFACES` to the LAN adapter's name as the server's start-up line prints it. Windows often gives VPN adapters generic names such as "Ethernet 3", which no name filter recognises.
- Then scan once at home to see one tap appear. **Off unless `QC_ONE_TAP=1`**: the owner sets it only after confirming that the home's public IPv4 is its own, not shared with other customers (review 8, addendum 3). The sections below are the plan as first written; where they differ, this status wins.

**As built:**
- **At home**, both ends: one of this server's own interface networks (IPv4 by its netmask; IPv6 global or ULA by its /64; never loopback, 100.64/10 or link-local), **or** exactly the one public IPv4 the site's own name resolves to right now.
  - The name is `QC_HOME_NAME`, else `SIGNUP_PUBLIC_URL`'s host.
  - The answer is cached 60 s at most; a failure, or anything but one public IPv4, means not at home. IPv6 clients never match the name.
  - An interface's IPv4 network counts only on a private (RFC 1918) address with a mask of /16 or narrower (review 8, T5): mesh and gaming VPNs put public ranges on a virtual adapter.
  - Virtual machine, WSL and VPN adapters (vEthernet, VMware, VirtualBox, Tailscale, ZeroTier, Hamachi, Radmin, WireGuard and similar) are left out by name. `QC_HOME_INTERFACES` (comma-separated names) can instead list exactly the interfaces that count.
  - The start-up log names the interfaces that count, never their addresses. On the owner's PC the default is just the LAN adapter.
  - Code: `server/qcPopup/home.ts`.
- **Numbers only at home** (T2): `POST /wh-api/qc/qr` answers `{ nonce: null }` elsewhere. The QR then shows the plain page link and stops asking. A number lives 60 s and works once; the QR asks for a new one every 30 s while visible.
- **Check:** `POST /wh-api/qc/qr/check`, 30 a minute per person.
- **The address:** the link's number and code leave it at start-up, before the router or the client log sees them (T3).
- **Both screens name the device** from our server's closed list: the TV says "This device shows as: “Chrome on a TV”", and the phone asks "Sign in “Chrome on a TV” as you?" with the code to compare, "On your home network", and the warning line.
- **After the tap**, the TV says "Signed in as …", and Jellyfin's device list shows the TV under that person.
- **Anywhere else**, the typed form with an empty field, and a line: "A scanned code signs in with one tap only at home, and only for a minute."

**Security review 8: agreed, with these changes.** If this design is chosen, they replace the matching parts below.
- **T1 (must): "home" means one of this server's own networks.** The Q5 list is not enough here.
  - Never loopback. Behind Caddy on the same machine, a lost client address arrives as 127.0.0.1; with the Q5 list, the whole internet would then get one tap.
  - No link-local addresses, and not "any shared /64": cafés and hotels put many strangers in one.
  - Instead: read `os.networkInterfaces()` (skipping loopback and 100.64/10), and re-read it every few minutes. An address is home when it falls inside one of those subnets: IPv4 by the interface's netmask, IPv6 (global or ULA) by its /64.
  - This covers a home on public IPv6, usually leaves out a separate guest Wi-Fi subnet, and finds nothing in a container, so it fails safe.
  - A new `isHomeAddress` applies at both ends; `isPrivateAddress` stays for the pop-up's words only. Tests use a fake interface list.
- **T2 (should): numbers only for home callers.** `POST /qr` answers `{ nonce: null }` elsewhere; the QR then shows the plain page link and stops asking. An outside number could never get one tap anyway, and outsiders cannot fill the cap.
- **T3:**
  - Clear the address (`replaceState`) before anything that could log an error, so no log ever holds `#qr=` or `code=`.
  - A per-user check limit of about 30 a minute.
  - The one-tap screen keeps the warning line and says "on your home network".
- **T4, for the owner:** anyone on the home network or behind the router's address (a guest, a compromised smart device) can make a QR or link that gets one tap while the person opening it is also at home.
- **After release:** the owner scans once at home. If the router's NAT loopback shows home devices as the public address, one tap will not appear at home over IPv4. That is safe, but worth knowing.

## 1. The flow

1. **The device that wants to sign in** (signed out: the sign-in page's Quick Connect dialog, or Forgot password's "Sign in with your phone") gets a Quick Connect code from Jellyfin as today.
2. It asks our server for a **QR number**: `POST /wh-api/qc/qr`, empty body. It never sends the code.
   - Our server makes a random number (16 bytes, base64url, 22 characters) and keeps, in memory only: the device label (the closed browser × system list from its `User-Agent`, as for the pop-up), the address it came from, and when it ends.
   - The answer is `{ nonce, expiresAt }`.
3. The QR shows `<site>/quick-connect#qr=<nonce>&code=<code>`. The device asks for a **new number every 30 s** and redraws the QR. Each number lives **60 s**, so a scan just before a refresh still works, and a forwarded or photographed link goes stale within a minute.
4. **The phone** (signed in) opens the link. The page reads `qr` and `code` once, then clears the address. It asks our server `POST /wh-api/qc/qr/check` `{ nonce }` with its own Jellyfin `Authorization` header.
5. Our server answers `{ oneTap: true, device }` only when all of these hold. Otherwise it answers `{ oneTap: false }`, with no other field.
   - The number is known, has not ended, and has not been checked before. The first check uses it up, whatever the answer.
   - The phone is signed in, not disabled, and **not an administrator** (Q2).
   - Both addresses, the QR device's and the phone's, are on the **same home network** (section 2).
   - Unknown numbers, ended numbers and the wrong place all get the same answer, so the route cannot be used to test numbers.
6. **One tap:** the page asks "Sign in “Samsung Internet on Android” as you?". The label comes from our server, never from the link. Under it is the code from the link, to compare with the screen, then **Sign that device in** and **Not now**.
   - The tap calls Jellyfin's `Authorize` with the code and the session's own user id, as everywhere.
   - A refused code falls back to the typed form.
7. **Otherwise:** the ordinary form, with the field **empty** (the code from the link is never filled in). A quiet line says: "Type the code shown on that device. Scanned codes sign in with one tap only at home, and only for a minute."

## 2. "Same home network"

- Both addresses are private (10/8, 172.16/12, 192.168/16, 127/8, fc00::/7, fe80::/10, ::1; not 100.64/10), as in Q5.
- **Proposed addition:** both are IPv6 in the **same /64**. A /64 is one network segment: a home line gets its own, and a phone on mobile data gets its own. Without this, a home whose devices reach the site over public IPv6 (a site with an AAAA record) never gets one tap.
- Same public IPv4 never counts: carrier NAT puts strangers behind one address.

## 3. Limits and memory

- Issue: per address (an IPv6 address by its /64), 240 an hour. That is two devices showing a QR for an hour, refreshing every 30 s. At most 2,000 numbers live at once; past that, the answer is 503 and the QR falls back to the plain page link (typed).
- Check: the pop-up's user check (Q7), including the limit on unknown tokens. The same cross-site guard (Q6).
- Nothing on disk. Numbers and addresses are never logged. Answered checks are not access-logged (as Q8).

## 4. Where it is switched on

- The QR routes need only a Jellyfin address (`JELLYFIN_URL` or `JELLYFIN_INTERNAL_URL`) and are **on by default**: they replace a live feature. The pop-up's routes still need `QC_POPUP_ENABLED=1`.
- `/config.json` gets `qcQr: true` when they exist. Without them (the dev server, multi-server mode), the QR points at the plain page, and the code is typed.

## 5. What this does not stop

- Someone on the same home network (a guest on the Wi-Fi) can make a QR that gets one tap. The label says what it is, the code is shown to compare, and they could ask in person anyway.
- A phone photographing a QR on a screen at home and approving within the minute is the intended use.

## 6. Tests

- Server: issue (no code accepted, limits, cap, ends at 60 s), check (each condition above, used up after one check, the same answer for unknown, ended and elsewhere, administrators, unknown tokens), same-home (private pairs, IPv6 /64, not 100.64, not equal public IPv4).
- App: the QR refreshes every 30 s with a new number; the phone page with one tap, without (empty field), the hash cleared, admin.
- Browser on 8097 (heavy-lock): a "new device" context and a signed-in phone context with home addresses (one tap signs it in), public addresses (typed, empty field), a number older than 60 s (typed), and an administrator (typed).
