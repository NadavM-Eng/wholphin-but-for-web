<!-- The owner's short, plain-language explanation of who can see the people on the sign-in page: what Jellyfin shows today and to whom, why "home network only" does not work as is, the suggested fix, a later household list, and the questions. -->

# Who sees the people on the sign-in page: the short version

The full plan, with sources, is [hidden-users-plan.md](hidden-users-plan.md). This page is the same thing in plain words.

## What happens today

- The circles on "Who's watching?" come from two places: the people who already signed in **on this device**, and a list **Jellyfin itself hands out to anyone who asks**, without signing in.
- That list is not only names. For each person it also says whether the account **has no password**, whether it is an **administrator**, and **when they last watched**.
- Our site is not the only door. **Jellyfin's own web page** and the Jellyfin apps show the same list. So hiding the circles only on our site would hide nothing from someone who looks.
- Jellyfin has its own switch for this: **"Hide from sign-in screens"**, per person. Our admin panel already has it on each person's page. Every new account starts hidden; the people shown today were un-hidden at some point.

## Why "only at home" doesn't work as it is

- Jellyfin can hide some people from visitors outside the home, but only people who are also **not allowed to sign in from outside**. It never hides the whole list from outside.
- And behind the reverse proxy, Jellyfin probably **thinks every visitor is at home**: it sees the proxy's address, not the visitor's. I checked this on the test servers: a visitor's outside address was ignored and counted as home. On your real server this depends on one setting I did not look at (question 6).

## The suggestion

**Step 1, small and real:**

1. **Hide everyone** in Jellyfin. The admin panel gets one button for all accounts, and a view of exactly what a stranger sees today.
2. Our sign-in page shows **only the people who signed in on this device**, like Netflix after you sign in on a TV. A new device shows "Another account": type a name and password, or use the phone code.

What you get: a stranger sees no names, no pictures and no "no password" markers, on our site, on Jellyfin's own page and in every Jellyfin app. The family TV keeps the circles of everyone who already signed in on it.

What it costs: on a **new** device, every Jellyfin app asks for the name the first time.

This becomes a setting for the site: **everyone** (as today), **people saved on this device**, or **nobody** (for a shared or public computer). You will be able to switch it in the admin panel.

**Step 2, only if you miss circles later:** a **household list** kept by our own server. People add themselves ("Show me on this site's sign-in screen"), and the list is shown only where you allow it:

- on devices where **someone from the family is already signed in** (most like Netflix);
- after typing a **household code**;
- or **only at home** (the least reliable: phones on mobile data and some routers look "outside").

## What happens to new accounts

- They start hidden in Jellyfin, so they never appear for strangers.
- They appear on the device where the person finishes signing up, because they are signed in there.
- With the household list, they appear for the family only if they tick "Show me".

## Good to know

- **Hidden is not locked.** An account without a password still opens for anyone who knows or guesses the name, hidden or not. A password, or the 4-digit PIN the app can put on the family TV, is the real protection.
- **Signed-in people can always see each other's names**: Jellyfin shows every account to anyone who is signed in. Hiding is about the sign-in screen and strangers.
- A code or "hide" trick only in our page would be decoration: the list would still be one step away.

## Cost

- Step 1: about **3 days** of agent work.
- People choosing "hide me" themselves (if you keep everyone shown): about **1.5 days**.
- Step 2, the household list: about **6 days**.

## What I need from you

1. **Hide everyone** in Jellyfin, knowing new devices then type the name in every app?
2. Which setting for the site: **everyone**, **saved on this device** (suggested), or **nobody**?
3. Is "saved on this device" enough for the **family TV**, or should people who never signed in there also get a circle (step 2)?
4. If step 2: who sees the household list: **a signed-in family device**, a **household code**, or **only at home**?
5. Should people **choose for themselves** whether they are shown? Should "show me" need your click?
6. May we **look** (look only) at one Jellyfin setting, Networking → **Known proxies**? If it is empty, Jellyfin thinks everyone is at home. Changing it needs your yes and a Jellyfin restart.
7. **Accounts without a password:** give them passwords, and use the PIN on the family TV instead?
