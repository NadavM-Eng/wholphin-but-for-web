<!-- The owner's short, plain-language explanation of the proposed "Forgot my password" flow: what Jellyfin does today, the phone-first shortcut, what the owner checks and clicks, and the risks. -->

# "Forgot my password": the short version

The full plan, with sources, is [password-reset-plan.md](password-reset-plan.md). This page is the same thing in plain words.

## What Jellyfin does today

- Its own "forgot password" writes a secret number into a **file on your server PC**, and only when the person is at home on your network. You would have to open that file and read the number to them. And the number itself becomes their new password.
- Its "Reset password" button in the dashboard **removes** the password, so anyone who knows the name can walk in until a new one is set. Better to type a new password for them instead.
- So today, when someone forgets, you set a new password by hand and tell them.

## What would change

**Step 1: "Sign in with your phone."** Many people forget their password only when they get a new TV or computer, while their phone is still signed in. The "Forgot password?" screen first offers this: the new screen shows a 6-digit number, the person types it on their phone (Settings → Quick Connect), and they are in. No new password, no work for you. Jellyfin already has this; our app already has both halves.

**Step 2: "Ask the owner for a new password."** For everyone else:

1. The person taps **"Forgot password?"** next to their name and writes who they are and how you can reach them.
2. Their screen shows a **6-digit phone code**: "If the owner calls you, read them this code."
3. You see the request in the same **"Waiting for approval"** list as new accounts, marked with a key: **Password reset**.
4. You check it's really them (below) and click **Approve**.
5. On the device that asked, they choose a new password and they are in. Or you send them a link by WhatsApp instead.

## How you know it's really them

This is the one real danger: someone pretending to be Dana to take over Dana's account. The request shows you:

- **Has this device been used by Dana before?** "Yes: the living-room TV, 2 days ago" is a good sign. A never-seen device is not proof of anything bad (a new phone), but call first.
- **The phone code.** Call Dana on the number *you* have (not one written in the request) and ask her to read the code. If it matches, you are talking to the person holding that device.
- **"Was this you?"** If Dana is still signed in somewhere, her app asks her. A "No" stops it; a "Yes" from her own phone is nearly proof.

A summary at the top says **Strong** or **Weak: check by phone**.

## Good to know

- Approving a reset **signs the person out everywhere** and the old password stops working. So if someone ever tricked you, the real person would notice right away.
- Our server still holds **no master key** to Jellyfin: every reset needs your click.
- The request looks exactly the same whether the name exists or not, so it can't be used to find out who has an account.
- Administrator accounts can't be reset this way.

## Ideas to make forgetting less painful

1. **Phone first** (step 1 above): the biggest win, almost free.
2. **Let phones save the password**: the new-password screen is set up so the phone offers to remember it.
3. **Kids and the family TV**: instead of an account with no password (anyone could get in from the internet), the TV stays signed in behind a 4-digit PIN. The app can already do this.
4. **Each person picks how to be reached** if they forget: call me, WhatsApp me, email me, or "my phone approves".
5. **Recovery codes** shown once when the account is made. Strong, but many people lose them.

## What I need from you

1. Is **Quick Connect** switched on in your Jellyfin? Step 1 needs it. (I didn't look.)
2. Should the **phone code** be required every time, or only when the device is new?
3. Should a reset also **unlock** an account locked by too many wrong passwords?
4. How long should a reset link work? (24 hours suggested.)
5. **"Was this you?"** on the person's other devices: yes or no?
6. **Kids:** PIN on the family TV instead of no password, OK?
7. **Recovery codes** and **"how to reach me"**: wanted?
