<!-- Design of the live push channel for sign-up and password-reset status: one Server-Sent Events channel from our server, for the person's waiting device (keyed by its ticket) and for the admin panel (keyed by the administrator's token). For the security engineer's review before any code. -->

# Live status for sign-up and reset: design

Status: design only (2026-12-08). The owner asked for it: once the owner approves a request, the waiting device should switch "at once, or at least as fast as possible" to "Approved: choose your password". The security engineer reviews this before it is built. The admin panel developer agreed the admin event shape (section 3).

## 1. What changes for people

- **The waiting device** switches with no reload when its request changes: approved (choose your password; for a reset, choose a new password), not approved, no answer, a renewed link, the link expired or a new one asked for. The new state is exactly the existing board; only the moment of the swap is new.
- **The request card** on "Who's watching?" updates the same way.
- **The admin panel's** waiting list and badge update when anything changes.
- Today all of these ask every 60 s (`refetchInterval`), and that stays as the fallback.

## 2. One channel, two kinds of listener

Both live under `/wh-api/signup` on our own server and answer `text/event-stream`. Browsers read them with `fetch` and a stream reader, not `EventSource`: EventSource can send neither a header nor a body, and a ticket or token must never sit in an address, where logs keep it.

| | The person's waiting device | The admin panel |
|---|---|---|
| Request | `POST /wh-api/signup/events` with `{ ticket }` in the JSON body (the ticket rules of `/status`: never in the address) | `GET /wh-api/signup/admin/events` with the app's own Jellyfin `Authorization` header |
| Checked | the ticket, by its hash, as `/status` does; unknown: `404`, nothing more | the token through `adminCheck` (Jellyfin `/Users/Me`, the 60 s yes-cache by token hash, as every `/admin` call); not an administrator: `401` or `403` |
| Events | `event: changed` with `data: {}` whenever **this** request's public status changes. The device then asks `/status` as today, so nothing new is ever revealed. | `event: changed` with `data: {"rev": n}`, where `rev` goes up on any change to rows or settings. No row data; the panel refetches its lists with its own authorised calls. |
| On connect | one `changed` at once, so a reconnect always resyncs | the same, with the current `rev` |
| Ends | after the request is finished, withdrawn or erased (one last `changed`), or at the lifetime limit | at the lifetime limit; at any refusal on reconnect |

- **Keep-alive:** a `: ping` comment every 25 s keeps proxies (Caddy) from cutting a quiet stream. It costs nothing.
- **How changes are noticed:** every change already goes through the store (`store.mutate`). After each write the server bumps one in-memory `rev` and wakes its listeners.
  - Admin listeners get the new `rev`.
  - Each ticket listener recomputes its own request's public status in memory (no Jellyfin call, no disk read) and sends `changed` only when that differs from what it last sent.
  - Time alone also changes a status (a link expires, a request runs out after 30 days), so a 30 s timer runs the same comparison while any ticket listener is open.
- **No Jellyfin call per stream or per event.** The only Jellyfin call is the admin check at connect, which is cached.

## 3. Limits (it is a held-open connection, so it must be cheap and bounded)

- **Per address** (by `limitKey`, IPv6 by /64): at most 4 open ticket streams and 4 admin streams. One more closes the oldest of that address.
- **Per admin token:** at most 4 open streams.
- **For everyone:** at most 200 open streams; beyond that `503`, and the page keeps polling.
- **Opening a stream** counts against the existing ticket limiter (per address). Admin opens use the admin limiter.
- **Lifetime:** every stream closes after 15 minutes. The client reconnects; the ticket is checked again, and the admin token through `adminCheck`. A token revoked or demoted therefore loses its stream within 15 minutes, while it loses every other admin call at once.
- **Nothing is written to disk** for a stream; addresses are kept in memory only, as for the other limits.

## 4. The client

- **A small reader** (`src/api/signup/events.ts`) for both kinds:
  - it opens the stream with `fetch`, parses `event:` and `data:` lines, and calls `onChange`;
  - it closes when the tab is hidden and reopens when it is visible again;
  - after a failure it retries with backoff from 1 s up to 60 s;
  - while it is down, the 60 s polling carries on, so nothing is lost.
- **The person's side:** `useRequestStatus` keeps its query. A `changed` event just refetches it, and the views switch as they do now after a refetch.
- **The admin side:** `signupApi.admin.events(onChange, signal)` is in `types.ts`, the HTTP client and the mock. The admin panel developer uses it for the list and the badge, as agreed (their proposal: refetch `/admin/requests` and `/admin/count`, and the settings when they changed).
- **The mock (`VITE_SIGNUP_MOCK=1`)** fires the same events after each change and on the same timer, so both sides work in development without our server.

## 5. Later

- The Quick Connect pop-up ([quick-connect-popup-plan.md](quick-connect-popup-plan.md)) can use the same reader and server hub for a signed-in person's own events, once both reviews are through.
- The design has no push for closed tabs. Push (Web Push) comes later.

## 6. Questions for the review

1. Is 15 minutes the right lifetime for an admin stream, given that a demoted administrator keeps receiving `rev` numbers (never data) until then?
2. Is a ticket stream acceptable at all, given that it tells the holder of a ticket *when* the owner acted, a little sooner than polling would? It reveals nothing else.
3. Are the limits (4 per address, 4 per token, 200 in all) right for this server?
