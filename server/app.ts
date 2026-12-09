import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Hono } from 'hono'
import { compress } from 'hono/compress'
import { createAdminCheck } from './adminCheck.ts'
import { SEERR_MOUNT, type ServerConfig } from './config.ts'
import { openJsonStore } from './dataStore.ts'
import { createQcPopupRoutes, QC_MOUNT } from './qcPopup/routes.ts'
import { createUserCheck } from './qcPopup/userCheck.ts'
import { createHomeTest } from './qcPopup/home.ts'
import { createQcQrRoutes, QC_QR_MOUNT } from './qcPopup/qrRoutes.ts'
import { createSeerrProxy } from './seerrProxy.ts'
import { SEERR_ACCESS_ADMIN_MOUNT } from './seerrAccess/accessAdminRoutes.ts'
import { SEERR_ACCESS_MOUNT } from './seerrAccess/accessViewerRoutes.ts'
import { createSeerrServerMode } from './seerrAccess/serverMode.ts'
import { SEERR_VIEWER_MOUNT } from './seerrAccess/viewerRoutes.ts'
import { securityHeaders } from './security.ts'
import { createBotCheck } from './signup/botCheck.ts'
import { noMail } from './signup/mail.ts'
import { createSignupRoutes, reviveSignupData, SIGNUP_MOUNT } from './signup/routes.ts'
import { initCatalog, reviveCatalog } from './settings/catalog.ts'
import { createSettingsRoutes, SETTINGS_MOUNT } from './settings/routes.ts'
import { createSignupSecrets } from './signup/secrets.ts'
import { createStaticHandler } from './static.ts'
import { defaultSignupSettings } from '../src/api/signup/engine.ts'

/** Sign-up and password-reset routes, when SIGNUP_ENABLED (docs/spec/auth/registration-plan.md 6.8). */
function signupRoutes(cfg: ServerConfig) {
  const signup = cfg.signup
  if (!signup || !cfg.dataDir) return null
  const secrets = createSignupSecrets(signup.secret)
  return createSignupRoutes({
    cfg: { trustProxy: cfg.trustProxy, signup },
    store: openJsonStore({ dir: cfg.dataDir, name: 'signup.json', init: () => ({ settings: defaultSignupSettings(), requests: [] }), revive: reviveSignupData }),
    secrets,
    botCheck: createBotCheck({ secret: secrets.altchaSecret, keySecret: secrets.altchaKeySecret }),
    checkAdmin: createAdminCheck({ jellyfinUrl: signup.jellyfinInternalUrl }),
    mailer: noMail,
  })
}

/** Default settings and presets for everyone, when SETTINGS_DEFAULTS_ENABLED (docs/spec/settings/default-settings-research.md, option B). */
function settingsRoutes(cfg: ServerConfig) {
  const s = cfg.settingsDefaults
  if (!s || !cfg.dataDir) return null
  return createSettingsRoutes({
    cfg: { trustProxy: cfg.trustProxy },
    store: openJsonStore({ dir: cfg.dataDir, name: 'settings.json', init: () => initCatalog(Date.now()), revive: reviveCatalog }),
    checkAdmin: createAdminCheck({ jellyfinUrl: s.jellyfinInternalUrl }),
    checkUser: createUserCheck({ jellyfinUrl: s.jellyfinInternalUrl }),
  })
}

/** "Someone wants to sign in as you", when QC_POPUP_ENABLED (docs/spec/auth/quick-connect-popup-plan.md). */
function qcPopupRoutes(cfg: ServerConfig) {
  const qc = cfg.qcPopup
  if (!qc) return null
  return createQcPopupRoutes({
    cfg: { trustProxy: cfg.trustProxy },
    checkUser: createUserCheck({ jellyfinUrl: qc.jellyfinInternalUrl }),
    checkAdmin: createAdminCheck({ jellyfinUrl: qc.jellyfinInternalUrl }),
  })
}

/** One-tap QR sign-in at home, when QC_ONE_TAP (docs/spec/auth/qr-one-tap-plan.md). */
function qcQrRoutes(cfg: ServerConfig) {
  const qr = cfg.qcQr
  if (!qr) return null
  return createQcQrRoutes({
    cfg: { trustProxy: cfg.trustProxy },
    checkUser: createUserCheck({ jellyfinUrl: qr.jellyfinInternalUrl }),
    home: createHomeTest({ enabled: true, homeName: qr.homeName, interfaceNames: qr.interfaces }),
  })
}

/** What the SPA reads from /config.json (src/api/config.ts). dist/config.json is the base, env wins. */
async function buildClientConfig(cfg: ServerConfig): Promise<Record<string, string | boolean>> {
  let base: Record<string, unknown> = {}
  try {
    const raw: unknown = JSON.parse(await readFile(join(cfg.distDir, 'config.json'), 'utf8'))
    if (raw && typeof raw === 'object') base = raw as Record<string, unknown>
  } catch {
    // none or invalid: env only
  }
  const out: Record<string, string | boolean> = {}
  for (const k of ['serverUrl', 'serverName', 'seerrProxyPath']) {
    if (typeof base[k] === 'string' && base[k]) out[k] = base[k]
  }
  // The sign-up routes exist (SIGNUP_ENABLED with its keys): the admin panel and the sign-in page may ask them.
  // Whether sign-ups are open is the routes' own answer (/wh-api/signup/info), not this flag.
  if (cfg.signup && cfg.dataDir) out.signup = true
  // The address people reach this site at (SIGNUP_PUBLIC_URL): the Quick Connect QR code points a phone there.
  if (cfg.signup?.publicUrl) out.publicUrl = cfg.signup.publicUrl
  // The pop-up routes exist (QC_POPUP_ENABLED): a new device announces its Quick Connect, signed-in pages ask.
  if (cfg.qcPopup) out.qcPopup = true
  // One-tap QR sign-in at home (QC_ONE_TAP): the device showing a QR asks for a number; without it the QR is the plain page.
  if (cfg.qcQr) out.qcQr = true
  // The settings routes exist (SETTINGS_DEFAULTS_ENABLED): signed-in pages read the defaults, the admin panel edits them.
  if (cfg.settingsDefaults && cfg.dataDir) out.settingsDefaults = true
  // Settings follow each person (SETTINGS_SYNC_ENABLED): off, the app keeps them in the browser as before.
  if (cfg.settingsSync) out.settingsSync = true
  // Request content without a Seerr sign-in (SEERR_SERVER_MODE): the app asks our server, never Seerr's sign-in.
  // Whether a working key is set is the routes' own answer (not_configured), not this flag.
  if (cfg.seerrServer && cfg.seerrUrl && cfg.dataDir) out.seerrServer = true
  if (cfg.jellyfinUrl) out.serverUrl = cfg.jellyfinUrl
  if (cfg.serverName) out.serverName = cfg.serverName
  if (cfg.seerrUrl) out.seerrProxyPath = SEERR_MOUNT
  else delete out.seerrProxyPath
  return out
}

export function createApp(cfg: ServerConfig): Hono {
  const app = new Hono()
  const serveStatic = createStaticHandler(cfg.distDir)
  const seerr = createSeerrProxy(cfg)

  app.use(securityHeaders(cfg))
  if (cfg.accessLog) {
    app.use(async (c, next) => {
      const t = Date.now()
      await next()
      // every visible page asks every 5 s: its answers would push the lines an incident needs out of the rotating log
      // (security review 4, Q8); refusals are still written
      const path = new URL(c.req.url).pathname
      if (c.res.status < 300 && ((c.req.method === 'GET' && path === `${QC_MOUNT}/pending`) || (c.req.method === 'POST' && path === QC_QR_MOUNT))) return
      // Path only: query strings can carry tokens.
      console.log(`${c.req.method} ${new URL(c.req.url).pathname} ${c.res.status} ${Date.now() - t}ms`)
    })
  }
  app.use(compress())

  app.get('/healthz', async (c) => {
    c.header('cache-control', 'no-store')
    try {
      await readFile(join(cfg.distDir, 'index.html'))
    } catch {
      return c.json({ status: 'error', reason: 'dist missing' }, 503)
    }
    return c.json({ status: 'ok' })
  })

  app.get('/config.json', async (c) => {
    c.header('cache-control', 'no-store')
    return c.json(await buildClientConfig(cfg))
  })

  app.all(SEERR_MOUNT, (c) => seerr(c))
  app.all(`${SEERR_MOUNT}/*`, (c) => seerr(c))

  const signup = signupRoutes(cfg)
  if (signup) app.route(SIGNUP_MOUNT, signup)
  const settings = settingsRoutes(cfg)
  if (settings) app.route(SETTINGS_MOUNT, settings)
  // the QR routes first: the pop-up's router is mounted on the folder above them
  const qcQr = qcQrRoutes(cfg)
  if (qcQr) app.route(QC_QR_MOUNT, qcQr)
  const qcPopup = qcPopupRoutes(cfg)
  if (qcPopup) app.route(QC_MOUNT, qcPopup)
  // the admin routes first: the asks' router is mounted on the folder above them
  const seerrServer = createSeerrServerMode(cfg)
  if (seerrServer) {
    app.route(SEERR_ACCESS_ADMIN_MOUNT, seerrServer.admin)
    app.route(SEERR_ACCESS_MOUNT, seerrServer.access)
    app.route(SEERR_VIEWER_MOUNT, seerrServer.viewer)
  }
  // Our own API never falls through to index.html: a missing route is a JSON 404 (with sign-up off, all of it).
  app.all('/wh-api/*', (c) => {
    c.header('cache-control', 'no-store')
    return c.json({ code: 'not_found', message: 'No such route' }, 404)
  })

  app.all('*', (c) => serveStatic(c))
  app.onError((err, c) => {
    console.error('request failed:', err instanceof Error ? err.message : err)
    return c.json({ error: 'internal_error' }, 500)
  })
  return app
}
