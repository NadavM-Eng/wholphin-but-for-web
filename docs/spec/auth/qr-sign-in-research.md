<!-- Research on how big products make "scan a QR with your phone to sign the TV in" both safe and one-tap, and which option fits Wholphin Web; input for the owner's choice of one-tap QR sign-in. -->

# One-tap QR sign-in: how the big products do it, and what fits us

Status: research, 2026-12-08. Nothing was built or changed. Where I could not confirm something from a source, it says so.

## Summary for the owner (about one page)

**The danger.** A QR code (or the link inside it) can be forwarded. A stranger starts a sign-in on their own device, sends you the link, you tap "approve", and the stranger is now signed in as you. Security people call this "remote phishing". The standard for TV-style sign-in (RFC 8628) names it as a known weakness and lists the cures.

**What the cures are, in plain terms.** There are only four ideas, and every big product uses some mix of them:

1. **Prove the two devices are near each other.** Best proof: Bluetooth range (passkey "hybrid" sign-in, Apple TV setup). Weaker but common: same home Wi-Fi (YouTube tells you to put the phone on the TV's Wi-Fi).
2. **Show the phone user who is asking.** The phone says "Samsung Internet on Android, near City X, wants to sign in". Steam shows a map and approximate location. Microsoft shows the app name. Netflix and YouTube show less.
3. **Make the code or link die quickly.** Minutes for Microsoft and YouTube codes. We plan 60 seconds, refreshed every 30.
4. **Make the person do something a stranger's link cannot trick them into.** Typing the code (what we did first, and you rejected), or comparing a number on both screens (Microsoft's newer prompt).

**Why Bluetooth is not an option for us.** The real Bluetooth proximity check exists only inside the passkey system, which is built into the operating system and browser. A normal web page cannot use Bluetooth to say "is that phone nearby?". Web Bluetooth only lets a page connect to a gadget, it works in Chrome and Edge but not Firefox or Safari, it needs a pop-up the user must accept, and it cannot make the TV "announce itself" to a phone. Other proximity tricks (ultrasonic sound, tapping phones together) need an app on the phone or are gone: Google dropped the Chromecast sound-pairing guest mode. So: no Bluetooth route without an app.

**Passkeys (WebAuthn hybrid)** are the one place where Bluetooth proximity is real, but it signs in with a passkey, which Jellyfin does not support. We would have to build our own passkey login on our server, and it still would not sign in through Jellyfin's own accounts without extra work. Large effort, and unproven on TV browsers. Not recommended now.

**What the big products really do, honestly.** Most of them (YouTube, Netflix, Disney+, Spotify, Prime Video) rely on short-lived codes plus "only type a code from your own TV", and many scammers abuse that. The strongest consumer one-tap flows are Steam and WhatsApp (phone shows the device and place, you approve), and both are still phished in the real world (WhatsApp "GhostPairing" and fake-QR campaigns). So no product is perfect. The ones that prove nearness in hardware (Apple TV, Google TV setup, passkeys) are the safest, and they all need an app or the operating system.

**Our options, in short.**

| | Option | Safe against a forwarded link | Easy | Effort |
|---|---|---|---|---|
| A | Same home network only (our current plan) | Very good | One tap at home, typing away from home | Small |
| B | Rotating QR (30 s) alone | Fair: a forwarded link must be tapped within a minute | One tap | Small |
| C | Confirm screen with device label and place | Fair: depends on the person reading it | One tap | Small |
| D | Passkey hybrid | Excellent | Several steps | Very large |
| E | **A + B + C together** | Very good | One tap at home | Small to medium |

**Recommendation: Option E.** Keep the security engineer's plan (home network only, new number every 30 s and 60 s life, one use), and add the three things the big products do that cost almost nothing: the phone shows the *device name from our server* and the same short check word on both screens, the TV shows "Signed in" with the phone's user, and a "was this you?" line in the user's sessions. Away from home it falls back to typing the code. One caution comes from our own plan: **the "home network" test only works if our server sees the devices' real home addresses.** If everyone reaches the site through its public name and the router rewrites addresses, a phone and a TV at home look like one public address, and the plan (which, rightly, never trusts "same public address") would never give one tap. See "Caveats" below.

## 1. How the big products do it

All of these are facts from the sources linked at the end of each line, unless marked.

### YouTube on TV
- The TV offers "Sign in with your phone" (a QR code) or a code to type at a short web address (`yt.be/activate`, `youtube.com/tv/activate`). Google's help page says for phone sign-in the TV and phone should be on the same Wi-Fi and the phone should not use mobile data. [Google: sign in to YouTube on a smart TV](https://support.google.com/youtube/answer/3015415) · [YouTube TV sign in](https://support.google.com/youtubetv/answer/16519270)
- If the code expires, the TV is reloaded to get a fresh one (same source).
- I could not find official pages describing what the phone's confirmation screen shows, or an account warning on forwarded links. Most search results were unofficial "activate" sites, which I ignored. **Unverified:** whether YouTube shows the TV's name or place on the confirm screen.
- Same-Wi-Fi is guidance, not proven to be enforced. **Unverified.**

### Netflix
- Choose "Sign in" on the TV, scan the QR with the phone camera, tap the link and confirm "Sign in to TV"; or use `netflix.com/tv2` with a code. [Netflix help](https://help.netflix.com/node/311830241325668)
- Netflix's help only tells people not to share TV codes and to sign out unknown devices. Netflix also has a "household" check tied to the home network. [Netflix household](https://help.netflix.com/en/node/127200) That check limits use, it is not part of sign-in.
- Not found: what protects against a forwarded link beyond code expiry.

### Disney+, Spotify, Prime Video
- My searches found no official pages for these, so I do not state their details. It is widely known that they use a short code typed at an activation address; treat that as **unverified**.

### Microsoft device code flow
- User opens `microsoft.com/devicelogin` and types a code. Since 2021 an extra prompt asks the user to confirm the **application name** they are signing in to, to "prevent phishing"; it cannot be turned off. [Microsoft docs](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-device-code)
- It is still heavily abused: the group Storm-2372 sends victims a code and a link and they type it. Microsoft's main advice is to block device-code sign-in entirely where it is not needed. [Microsoft security blog](https://www.microsoft.com/security/blog/2025/02/13/storm-2372-conducts-device-code-phishing-campaign/) Lesson for us: showing a name is not enough on its own; a typed or one-tap approval that a stranger can set up remotely is exactly what gets abused.

### Google TV / Android TV setup, Apple TV setup
- Google TV: setup centres on a QR code on the TV; on some Android phones the TV is found automatically nearby; iPhone users scan the QR. [Google blog](https://blog.google/products-and-platforms/platforms/google-tv/setup-new-google-tv-improvements/) · [Google TV help](https://support.google.com/googletv/answer/10050221)
- Apple TV: "tap to set up" holds the iPhone close, using Bluetooth Low Energy that only reaches about a foot or so. [TechCrunch](https://techcrunch.com/?p=883772) · [MacRumors](https://www.macrumors.com/2013/09/25/apple-highlights-new-apple-tv-6-0-automatic-setup-feature-in-support-document/)
- These prove nearness in hardware and are built into the operating systems. A web page cannot copy them.

### Chromecast and casting
- Chromecast "guest mode" played an inaudible sound carrying a 4-digit PIN, so only a phone in the same room could join, with typing as fallback. Google has since removed guest mode. [TechCrunch](https://techcrunch.com/?p=1022639) · [Google: guest mode](https://support.google.com/chromecast/answer/6109292) · [9to5Google](https://9to5google.com/2023/08/23/chromecast-guest-mode/)
- Normal casting relies on being on the same network.

### Steam
- Scan the QR in the Steam app; the app shows a **map with the approximate location of the device** being signed in and you approve or deny. Steam Guard mobile must be set up. [Steam support](https://help.steampowered.com/faqs/view/7EFD-3CAE-64D3-1C31) Location comes from the internet address, so it is only rough, and scammers have shown fake QR codes on fake sites. [Steam community thread](https://steamcommunity.com/discussions/forum/0/3771238827770284312)

### WhatsApp Web and linked devices
- Scan the QR from inside the phone app; the phone then lists "linked devices" you can remove. I found no official page in these results, so the design is from the attack reports. Criminals trick people into scanning their QR ("GhostPairing", fake-site QR campaigns); the defences are reviewing the linked devices list and two-step verification. [Malwarebytes](https://www.malwarebytes.com/blog/news/2025/01/whatsapp-spear-phishing-campaign-uses-qr-codes-to-add-device) · [Malwarebytes, GhostPairing](https://www.malwarebytes.com/pl/blog/news/2025/12/the-ghosts-of-whatsapp-how-ghostpairing-hijacks-accounts)
- Lesson: one tap from a QR is exactly the behaviour attackers copy. It stays safe only when the scan cannot be done remotely.

## 2. Standards

- **RFC 8628, OAuth device grant.** Section 5.4 describes remote phishing (attacker starts the flow, sends the victim the link and code). Mitigations it lists: tell the user they are authorizing a device, ask whether the device is in front of them, show device details, keep the code lifetime short. Section 5.7 says the code can be sent by sound or Bluetooth so only people nearby receive it. Section 5.1 says rate-limit guesses; a guessed user code only lets an attacker link *their own* account. [RFC 8628, section 5](https://datatracker.ietf.org/doc/html/rfc8628#section-5)
- **FIDO / WebAuthn "hybrid" (formerly caBLE), CTAP 2.2/2.3.** The device without the passkey shows a QR; the phone scans it; Bluetooth Low Energy is used only to prove the phone is close; the real data travels through an encrypted tunnel on the internet. The key stays on the phone, so a forwarded QR does not help an attacker. FIDO is now moving this into a separate "Proximity Exchange Protocol" (working draft, July 2026). [FIDO PXP draft](https://fidoalliance.org/specs/hybrid/proximity-exchange-protocol-v1.0-wd-20260717.html) · [Corbado overview](https://corbado.com/blog/webauthn-passkey-qr-code) (vendor blog) · [Thales](https://thalesdocs.com/oip/fido2-sdk/fido2-sdk-hybrid-transport/) 
  - Can a website use it? Only by asking the browser to do a normal passkey sign-in; the browser and the operating system run the QR and Bluetooth parts. Chrome on desktop, Safari and recent Firefox on Windows and Mac are reported to offer it (sources are vendor blogs and a Mozilla bug saying Firefox lacks it where the OS has no passkey API; I did not verify exact versions). I found nothing saying Android TV browsers can do it; **treat as unlikely and unverified**. It also requires that the *account has a passkey*, and Jellyfin has none. [Mozilla bug](https://bugzilla.mozilla.org/show_bug.cgi?id=1543674)
- **Web Bluetooth.** Works in Chrome and Edge (desktop and Android); Firefox and Safari do not support it, with no plan from Mozilla. Not confirmed for Android TV browsers. A page can only scan and connect to gadgets, behind a user pop-up; in my understanding (not checked in a source here) a page cannot broadcast as a Bluetooth device, which the "TV announces itself" idea would need. [WHATWG status](https://raw.githubusercontent.com/whatwg/bluetooth/main/implementation-status.md) · [caniuse](https://caniuse.com/web-bluetooth)
- **Newer web APIs for nearby sign-in.** I found none that fit. Web NFC and Nearby Share searches returned nothing usable; the idea is not available to ordinary browsers I can name. The only nearby-sign-in feature in browsers is the passkey hybrid flow above.

## 3. Options for us (ordinary browsers, small server, no app)

Reminder of our setup: the TV shows a Jellyfin Quick Connect code; our server hands the TV a short-lived "QR number"; the phone opens the link and our server decides.

### A. Home-network rule only
- **How:** one tap only when our server sees the TV and the phone on the same private home network (or same IPv6 /64); otherwise typing.
- **Forwarded link:** a stranger away from home never gets one tap. Strong.
- **Same Wi-Fi / guest network:** a guest on the Wi-Fi can still start a request, and a phone on that same guest network could be tricked. A separate guest network (usually isolated and a different range) is not the same network, which helps.
- **Easy:** one tap at home; typing away. **Browsers:** all. **Effort:** small (server compares two addresses).
- **Weak spot:** needs real home addresses to reach our server (see Caveats).

### B. Short-lived rotating QR alone
- **How:** new number every 30 s, each lives 60 s, used once.
- **Forwarded link:** shrinks the window to a minute, but a live attacker can forward a fresh link in seconds, and there is no check that the phone is near. Fair, not enough alone.
- **Easy:** one tap. **Browsers:** all. **Effort:** small.

### C. Confirm screen showing the real device and place
- **How:** the phone page says "Samsung Internet on Android, near City X" using what our server saw, never what the link says (as in Steam, Microsoft). Show the same words on the TV.
- **Forwarded link:** helps only if the victim reads it. Plain address-based location is rough and can be hidden by a VPN. Fair.
- **Easy:** one tap plus a glance. **Browsers:** all. **Effort:** small (the label code already exists for the pop-up).

### D. Passkey hybrid
- **How:** add passkey registration and sign-in to our own server and use the browser's QR plus Bluetooth check.
- **Forwarded link:** excellent, because the proof is in hardware.
- **Easy:** needs the phone to hold a passkey for this site first, several prompts. **Browsers:** desktop Chrome/Edge/Safari, some Firefox; unknown on Android TV. **Effort:** very large (our own passkey store; Jellyfin has no passkeys, so sign-in would need a bridge to create a Jellyfin session).
- Not realistic for "friend's laptop signs in with one tap".

### E. Hybrid: A + B + C (recommended)
- **How:** home-network rule decides *whether one tap is offered*; rotating one-use numbers shrink the window; the confirm screen names the device (from our server) and shows the matching code; afterwards the phone user can see and remove sessions, and an optional "new sign-in" notice goes to the account.
- **Forwarded link:** blocked away from home by A; inside a stranger's own network it does not match; a rotated number is dead within a minute.
- **Same Wi-Fi guest:** still possible, but the device label and the code are shown and a guest can only attack people on the same network.
- **Easy:** one tap at home, typing elsewhere. **Browsers:** all. **Effort:** small to medium; most is already planned in `docs/spec/auth/qr-one-tap-plan.md`.

## 4. Recommendation

Choose **E**, built on the existing plan. Reasoning: it is the only mix that keeps one tap, works in every browser including TV browsers, needs no app, and copies the proof that actually works in the big products (nearness, shown identity, short life). Bluetooth and passkeys cannot be reached from an ordinary web page without much more work and leave out TV browsers.

Small additions worth making to the plan:
1. On the phone, show the device label and the place word from our server above the button, and show the same label on the TV, so the person can match them (Steam/Microsoft idea).
2. After a one-tap sign-in the TV shows who signed in, and the user's own device list shows the new session (WhatsApp "linked devices" idea).
3. Keep away-from-home as typing, and keep administrators on the typed path as the plan says.
4. Optional later: let the owner list "my home public address" so a household that always goes through the public name still gets one tap.

## 5. Caveats and things I did not verify

- **Home-network detection depends on the reverse proxy.** Our server must trust the proxy's forwarded address header only from the proxy itself. If devices reach the site by its public name and the router does not keep their LAN addresses, both devices appear as one public address, which the plan correctly refuses to trust (carrier-grade NAT puts strangers behind one address). Fix with a local DNS name for home use or the optional home-address list. This needs testing on the real home setup before anyone relies on it.
- Unverified: YouTube's confirm screen contents, whether YouTube enforces same Wi-Fi, Disney+, Spotify and Prime Video details, WebAuthn hybrid on Android TV browsers, Web Bluetooth on Android TV, exact browser versions for hybrid. Several sources are vendor blogs.
- Search results were US-only and some pages were unofficial; I only relied on official or well-known pages for facts.
