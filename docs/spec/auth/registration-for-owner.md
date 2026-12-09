<!-- The owner's short, plain-language explanation of the proposed "create an account, wait for approval" feature: how sign-in works now, what changes, what the owner clicks, and the risks. -->

# "Create an account": the short version

The full plan, with sources, is [registration-plan.md](registration-plan.md). This page is the same thing in plain words.

## How signing in works today

- A person types their name and password on the sign-in page.
- The page sends them **straight to Jellyfin**. Jellyfin checks the password and gives the browser a kind of **pass** (a long random code). The browser shows that pass every time it asks Jellyfin for something, so the person stays signed in.
- Our own small server (the one that delivers the app) never sees the password and never holds the pass.
- Only an administrator, you, can make a new account: in Jellyfin's dashboard, in our admin panel, or through a Wizarr invite.
- Jellyfin has **no "sign up" button of its own**. I checked its code: a stranger can sign in, but never create an account.

## What would change

1. The sign-in page gets a **"Create an account"** link (only while you have sign-ups switched on).
2. The person fills in a short form, in Hebrew or English (it starts in the language of their phone or computer, and the app later starts in the language they pick here):
   - the name they want,
   - **who they are** ("Dana, Avi's sister"), so you know whom you are letting in,
   - their email, if they want a message when you decide (optional, your choice).

   No password yet. **Nothing is created in Jellyfin.** The request just waits in a short list on our server.
3. You approve or reject it in the admin panel.
4. Once approved, the person opens their personal link (on the same phone it simply appears; or it comes by email; or you send it by WhatsApp), **chooses their password**, and they are in. From then on it is a completely normal Jellyfin account: it works in the TV app, phone apps, everywhere.

## What you click

Admin panel → **Users** → **"Waiting for approval (2)"**. Each request shows the name, who they say they are, the language and how long it has waited.

- **Approve** → a small window with the libraries ticked the way you usually want them (you set the usual choice once; you can also say "same as Dana"), and a ready-made **set of settings** already picked: someone who asked in Hebrew gets "Hebrew viewers" (Hebrew menus, Hebrew subtitles). → **Approve**. The account is made at that moment, by your own signed-in admin panel, with exactly those libraries and settings. (The sets of settings are the separate "default settings" plan; until that exists, Approve offers the libraries only.)
- New accounts do not appear as a picture on the sign-in screen: people type their name, as they do now.
- **Reject** → gone. You choose whether they are told.
- **Copy link** → for someone who lost their link: you send it by WhatsApp.
- One switch: **Sign-ups open / closed**.

## The risks, in simple words

- **Strangers can ask.** Anyone who finds the page can send a request. Nobody gets in without your "yes". That is why the form asks who they are.
- **Spam.** Robots may fill in the form. They cannot get an account, only a place in the waiting list. The list has a limit (25), each internet address can send only a few requests, and the form includes an invisible "puzzle" that the browser solves in about a second. A real person does not notice it, but it makes sending thousands of requests slow and costly. No Google, no tracking, no outside service. You can close sign-ups with one switch at any time.
- **Passwords.** Our server never sees anyone's real password: it goes from their device straight to Jellyfin, which keeps it scrambled so that even Jellyfin cannot read it back.
- **If someone broke into our server:** in this design it holds **no master key** to Jellyfin. The worst they would find is the waiting list (names, notes, emails) and, for people approved in the last few days who have not finished yet, a one-time password that opens only that one new, limited account.
  - The other way to build it (let people choose their password when they ask, and you only unlock the account) is a bit smoother for them. But our server would then need a Jellyfin key that can do **anything** on your server, and Jellyfin has no "limited" keys. That is why I do not recommend it.
- **Wizarr** keeps working as it does now. This does not touch it. You can use both.

## What I need from you

1. **This design** (you approve, then they choose a password, no master key on our server), or the other one?
2. **Emails:** do you want them? If yes, which email account should send them? Without email, people see your answer on the same device, or you send them the link. And for you: an email for each new request, one summary a day, or none (the admin panel shows a count either way)?
3. Should email be **required**, optional, or not asked?
4. Should "who are you" be **required**?
5. **What new people get:** which libraries, downloads yes or no, Live TV yes or no, how many screens at once. Or "the same as" one person you name.
6. Should someone who asks in Hebrew get the **"Hebrew viewers"** settings picked for them?
7. Tell people when they are **not** approved?
8. Which **languages** on the form: Hebrew and English only, or all of the app's languages?
9. Start with sign-ups **closed** on the live site until you switch them on? (I suggest yes.)
