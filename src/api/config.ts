/**
 * Deployment config served at /config.json (public/config.json, default `{}`).
 * - serverUrl: when set, the app is locked to this one Jellyfin server and skips the server list.
 * - serverName: display name fallback until /System/Info/Public answers.
 * - seerrProxyPath: same-origin path that proxies Seerr (default /seerr-proxy).
 * - signup: our server has the sign-up and reset routes (/wh-api/signup; SIGNUP_ENABLED). Open or closed is their answer.
 * - qcPopup: our server passes a new device's Quick Connect on to the person's open pages (/wh-api/qc; QC_POPUP_ENABLED).
 * - qcQr: a QR shown at home carries a short-lived number for one-tap sign-in (/wh-api/qc/qr; QC_ONE_TAP).
 * - seerrServer: our server acts for each viewer in Seerr, so nobody signs in to Seerr (/wh-api/seerr, /wh-api/seerr-access; SEERR_SERVER_MODE).
 * - settingsDefaults: our server keeps the administrator's default settings and presets (/wh-api/settings; SETTINGS_DEFAULTS_ENABLED).
 * - settingsSync: settings follow each person through their Jellyfin account (SETTINGS_SYNC_ENABLED); off, they stay in the browser.
 */
export interface AppConfig {
  serverUrl?: string
  serverName?: string
  seerrProxyPath?: string
  signup?: boolean
  /** The address people reach this site at (SIGNUP_PUBLIC_URL), for links shown to other devices (the Quick Connect QR). */
  publicUrl?: string
  /** Our server has the "Someone wants to sign in as you" routes (/wh-api/qc; QC_POPUP_ENABLED). */
  qcPopup?: boolean
  /** Our server gives a QR shown at home a short-lived number for one-tap sign-in (/wh-api/qc/qr; QC_ONE_TAP). */
  qcQr?: boolean
  /** Our server acts for each viewer in Seerr with the administrator's key (/wh-api/seerr; SEERR_SERVER_MODE). */
  seerrServer?: boolean
  /** Our server keeps the administrator's default settings and presets (/wh-api/settings; SETTINGS_DEFAULTS_ENABLED). */
  settingsDefaults?: boolean
  /** Settings follow each person through their Jellyfin account, with marks and the row menu (SETTINGS_SYNC_ENABLED). */
  settingsSync?: boolean
}

let config: AppConfig = {}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined
}

export async function loadAppConfig(): Promise<AppConfig> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}config.json`, { cache: 'no-cache' })
    if (res.ok) {
      const raw: unknown = await res.json()
      if (raw && typeof raw === 'object') {
        const r = raw as Record<string, unknown>
        const pub = str(r.publicUrl)
        config = {
          serverUrl: str(r.serverUrl),
          serverName: str(r.serverName),
          seerrProxyPath: str(r.seerrProxyPath),
          signup: r.signup === true,
          publicUrl: pub && /^https?:\/\//i.test(pub) ? pub.replace(/\/+$/, '') : undefined,
          qcPopup: r.qcPopup === true,
          qcQr: r.qcQr === true,
          seerrServer: r.seerrServer === true,
          settingsDefaults: r.settingsDefaults === true,
          settingsSync: r.settingsSync === true,
        }
      }
    }
  } catch {
    // no config.json (or invalid): normal multi-server mode
  }
  return config
}

export function getAppConfig(): AppConfig {
  return config
}

/** For tests and the dev tools. */
export function setAppConfig(next: AppConfig) {
  config = next
}
