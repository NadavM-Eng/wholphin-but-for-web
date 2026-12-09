import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { ConfigError, loadConfig } from './config.ts'
import { homeInterfaceNames } from './qcPopup/home.ts'

let cfg
try {
  cfg = loadConfig()
} catch (e) {
  if (e instanceof ConfigError) {
    console.error(`Configuration error: ${e.message}`)
    process.exit(1)
  }
  throw e
}

const server = serve({ fetch: createApp(cfg).fetch, port: cfg.port, hostname: cfg.host }, (info) => {
  console.log(`Wholphin Web listening on ${cfg.host}:${info.port}`)
  console.log(`  serving ${cfg.distDir}`)
  console.log(`  Jellyfin: ${cfg.jellyfinUrl ?? 'not preset (users enter a server address)'}`)
  console.log(`  Seerr proxy: ${cfg.seerrUrl ? 'enabled' : 'disabled'}`)
  console.log(`  Sign-up and resets: ${cfg.signup ? 'enabled (open or closed in the admin panel)' : 'off'}`)
  console.log(`  Sign-in pop-up: ${cfg.qcPopup ? 'on' : 'off'}`)
  if (cfg.qcQr) {
    // names only, never addresses (security review 8, T5): the owner checks it is just the home network adapter
    const names = homeInterfaceNames(cfg.qcQr.interfaces)
    console.log(`  One-tap QR at home: on; home networks on: ${names.length ? names.join(', ') : 'none'}${cfg.qcQr.interfaces ? ' (QC_HOME_INTERFACES)' : ''}; site name: ${cfg.qcQr.homeName ? 'set' : 'none'}`)
  } else console.log('  One-tap QR at home: off')
  console.log(`  Settings follow the person: ${cfg.settingsSync ? 'on' : 'off'}; default settings and presets: ${cfg.settingsDefaults ? 'on (settings.json in DATA_DIR)' : 'off'}`)
  // where the key comes from, never the key
  console.log(`  Request content without a Seerr sign-in: ${cfg.seerrServer ? `on (key: ${cfg.seerrServer.envKey ? 'SEERR_API_KEY' : 'set in the admin panel'})` : 'off'}`)
})

let closing = false
function shutdown() {
  if (closing) return
  closing = true
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 5000).unref()
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
// Windows has no SIGTERM: the native supervisor (tools/windows/supervise.mjs) asks over IPC instead, and a lost
// channel (supervisor killed) stops the server too, so no orphan keeps holding the port.
if (process.send) {
  process.on('message', (m) => {
    if (m === 'shutdown') shutdown()
  })
  process.on('disconnect', shutdown)
  // The channel can close before this module finished loading; 'disconnect' was then emitted with no listener.
  if (!process.connected) shutdown()
}
