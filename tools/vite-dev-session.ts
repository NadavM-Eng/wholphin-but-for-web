// Dev-only Vite middleware: GET /__dev/session signs in to a test Jellyfin server with credentials from
// .env.local (read server-side; the password never reaches the browser bundle or any log) and returns
// { serverUrl, serverInfo, user, accessToken }. The browser route /dev/login consumes it.
//   (default)       same as ?server=test
//   ?server=test    TESTSRV_URL / TESTSRV_USER / TESTSRV_PASSWORD (the throwaway test server, port 8097)
//   ?server=real    TEST_JELLYFIN_URL / TEST_JELLYFIN_USER / TEST_JELLYFIN_PASSWORD (the real, shared Jellyfin, read-only use);
//                   refused unless WW_REAL_JELLYFIN=1 is set in the environment or .env.local, and logs a one-line warning
//   ?server=test-admin   the second throwaway server, kept for the admin panel work (tools/testserver/instances.mjs):
//                   TESTSRV_ADMIN_INSTANCE_URL (default http://localhost:8098), same users and passwords
//   &admin=1        with either of the two: the throwaway server's administrator (TESTSRV_ADMIN_USER /
//                   TESTSRV_ADMIN_PASSWORD); refused for any other server, for any URL that is not a throwaway's own
//                   (loopback, port 8097 or 8098)
// Optional ?deviceId=&deviceName= let the token belong to the browser's own device identity.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { loadEnv, type Plugin } from 'vite'

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

/** Ports of the throwaway test Jellyfins (tools/testserver/instances.mjs). The admin sign-in works against nothing else. */
const THROWAWAY_PORTS = new Set(['8097', '8098'])
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])
function isThrowaway(baseUrl: string): boolean {
  try {
    const u = new URL(baseUrl)
    return LOOPBACK.has(u.hostname) && THROWAWAY_PORTS.has(u.port)
  } catch {
    return false
  }
}

const quote = (s: string) => s.replace(/["\\\r\n]/g, '_')

export function devSession(): Plugin {
  return {
    name: 'wholphin-dev-session',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/session', (req: IncomingMessage, res: ServerResponse) => {
        void handle(req, res)
      })

      async function handle(req: IncomingMessage, res: ServerResponse) {
        if (req.method !== 'GET') return send(res, 405, { error: 'GET only' })
        // ?probe=1 only asks "is this our dev server?" (tools/shots devServer.ts, capture.ts): answer without signing in,
        // so waiting for a server does not sign in to the real Jellyfin every 400 ms
        if (new URL(req.url ?? '/', 'http://dev.local').searchParams.get('probe') === '1') return send(res, 200, { probe: true })
        // Re-read on every request so keys added to .env.local later are picked up without a restart.
        const env = loadEnv(server.config.mode, server.config.envDir || server.config.root, '')
        const q = new URL(req.url ?? '/', 'http://dev.local').searchParams
        const serverParam = q.get('server')
        const which = serverParam === 'real' || serverParam === 'test-admin' ? serverParam : 'test'
        const admin = q.get('admin') === '1'
        if (admin && which === 'real') return send(res, 403, { error: 'admin=1 needs server=test or server=test-admin' })
        // Tests and tools use the throwaway servers only: every sign-in on the real Jellyfin shows in its owner's activity log.
        if (which === 'real' && (process.env.WW_REAL_JELLYFIN ?? env.WW_REAL_JELLYFIN) !== '1') {
          return send(res, 403, { error: 'server=real needs WW_REAL_JELLYFIN=1 (tests use the throwaway server on port 8097)' })
        }
        const testUrlKey = which === 'test-admin' ? 'TESTSRV_ADMIN_INSTANCE_URL' : 'TESTSRV_URL'
        const [urlKey, userKey, passKey] =
          which === 'real'
            ? ['TEST_JELLYFIN_URL', 'TEST_JELLYFIN_USER', 'TEST_JELLYFIN_PASSWORD']
            : admin
              ? [testUrlKey, 'TESTSRV_ADMIN_USER', 'TESTSRV_ADMIN_PASSWORD']
              : [testUrlKey, 'TESTSRV_USER', 'TESTSRV_PASSWORD']
        const fallbackUrl = which === 'test-admin' ? 'http://localhost:8098' : undefined
        const baseUrl = (env[urlKey] ?? fallbackUrl)?.trim().replace(/\/+$/, '')
        const username = env[userKey]
        const password = env[passKey] ?? ''
        if (!baseUrl || !username) {
          return send(res, 404, { error: `${urlKey}/${userKey} not set in .env.local` })
        }
        if (admin && !isThrowaway(baseUrl)) return send(res, 403, { error: 'admin=1 works only against the throwaway test server' })
        // the second test server is only ever a throwaway one (it is also signed into as the test user)
        if (which !== 'real' && !isThrowaway(baseUrl)) return send(res, 403, { error: `server=${which} works only against a throwaway test server (loopback, port 8097 or 8098)` })
        if (which === 'real') console.warn('[dev-session] WARNING: signing in to the REAL Jellyfin (WW_REAL_JELLYFIN=1); use it read-only')
        const deviceId = (q.get('deviceId') ?? 'wholphin-web-dev-session').slice(0, 64)
        const deviceName = (q.get('deviceName') ?? 'Vite dev server').slice(0, 64)
        const authorization = `MediaBrowser Client="Wholphin Web", Device="${quote(deviceName)}", DeviceId="${quote(deviceId)}", Version="dev"`
        try {
          const infoRes = await fetch(`${baseUrl}/System/Info/Public`, { signal: AbortSignal.timeout(6000) })
          if (!infoRes.ok) return send(res, 502, { error: `System/Info/Public returned ${infoRes.status}` })
          const serverInfo: unknown = await infoRes.json()
          const authRes = await fetch(`${baseUrl}/Users/AuthenticateByName`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: authorization },
            body: JSON.stringify({ Username: username, Pw: password }),
            signal: AbortSignal.timeout(10000),
          })
          if (!authRes.ok) return send(res, 502, { error: `AuthenticateByName returned ${authRes.status}` })
          const auth = (await authRes.json()) as { AccessToken?: string; User?: unknown }
          if (!auth.AccessToken) return send(res, 502, { error: 'No access token in response' })
          return send(res, 200, { serverUrl: baseUrl, serverInfo, user: auth.User, accessToken: auth.AccessToken })
        } catch (err) {
          return send(res, 502, { error: err instanceof Error ? err.message : 'request failed' })
        }
      }
    },
  }
}
