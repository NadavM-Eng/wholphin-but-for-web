// Runs one release of the production server on Windows without Docker, restarts it after a crash with a growing
// back-off, writes its output to size-capped rotating logs, and stops it cleanly when asked.
//
//   node dev/native/bin/supervise.mjs --home dev/native --config <file> --port <n> [--release <name>] [--auto]
//
// Started hidden by tools/windows/start.ps1 or by the scheduled task of install-autostart.ps1; stopped by stop.ps1,
// which drops a stop request file into the run folder (Windows has no SIGTERM to send). The server is asked to stop
// over its IPC channel (server/index.ts) and is killed only if it does not exit within a few seconds.
// Those scripts run a copy of this file (and native-lib.mjs) from dev/native/bin/, so a branch switch or checkout in
// the working tree cannot change or remove the supervisor of the live server.
// Paths under --home (default: dev/native of this checkout): releases/, run/<port>/ (state), logs/<port>/.
// Configuration values are never written to the console or to the supervisor's own log lines.
// Writing the state file or the log can fail (a reader, a virus scan, a full disk): neither may ever stop the server.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ConfigFileError, RotatingLog, SERVER_KEYS, parseEnvFile, serverHasIpcShutdown, writeJsonSafe } from './native-lib.mjs'

const BACKOFF_FIRST_MS = 1000
const BACKOFF_MAX_MS = 60_000
/** A run this long counts as healthy: the next crash starts the back-off from the beginning again. */
const STABLE_MS = 60_000
const STOP_GRACE_MS = 8000

function args(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) continue
    out[a.slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true'
  }
  return out
}

const here = dirname(fileURLToPath(import.meta.url))
const a = args(process.argv.slice(2))
const nativeDir = a.home ? resolve(a.home) : resolve(here, '..', '..', 'dev', 'native')

function intSetting(cfg, key, fallback, min, max) {
  const raw = cfg[key]
  if (raw === undefined || raw === '') return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${key} must be an integer between ${min} and ${max}`)
  return n
}

/** Before the per-port log exists (bad arguments or configuration), errors go to a small fixed file as well. */
function fail(message, log) {
  if (log) log.write('[supervisor]', message)
  else {
    console.error(message)
    try {
      const dir = join(nativeDir, 'logs')
      mkdirSync(dir, { recursive: true })
      const p = join(dir, 'supervisor-errors.log')
      if (existsSync(p) && statSync(p).size > 256 * 1024) rmSync(p)
      writeFileSync(p, `${new Date().toISOString()} ${message}\n`, { flag: 'a' })
    } catch {
      // nowhere left to report it
    }
  }
  process.exit(2)
}

if (!a.config) fail('usage: node supervise.mjs [--home <dir>] --config <file> --port <n> [--release <name>] [--auto]')

let cfg, unknown
try {
  ;({ config: cfg, unknown } = parseEnvFile(readFileSync(resolve(a.config))))
} catch (e) {
  fail(`configuration file: ${e instanceof ConfigFileError ? e.message : 'cannot be read'}`)
}

let port, logMax, logFiles
try {
  port = intSetting({ PORT: a.port ?? cfg.PORT }, 'PORT', NaN, 1, 65535)
  if (Number.isNaN(port)) throw new Error('PORT is missing from the configuration file')
  logMax = intSetting(cfg, 'NATIVE_LOG_MAX_MB', 5, 1, 100) * 1024 * 1024
  logFiles = intSetting(cfg, 'NATIVE_LOG_FILES', 4, 1, 20)
} catch (e) {
  fail(`configuration error: ${e.message}`)
}

const runDir = join(nativeDir, 'run', String(port))
const statePath = join(runDir, 'state.json')
const stopPath = join(runDir, 'stop.request')
const holdPath = join(runDir, 'hold')
try {
  mkdirSync(runDir, { recursive: true })
} catch {
  fail(`cannot create ${runDir}`)
}
// --auto: started by the auto-start task (at sign-in/start-up and every few minutes as a watchdog). stop.ps1 leaves a
// hold file so a deliberate stop stays stopped until start.ps1 runs; the watchdog run then ends quietly.
if (a.auto && existsSync(holdPath)) process.exit(0)

// One supervisor per port. The lock is a named pipe this process listens on: Windows frees it when the process ends,
// however it ends, so a crash or a reboot never leaves a stale lock (a pid file could name a reused pid). Named pipes
// are machine-wide, so this also covers a supervisor in another session (an S4U task runs in session 0).
// A watchdog run that finds one running leaves without a log line.
const lock = await new Promise((done) => {
  const srv = createServer((s) => s.destroy())
  srv.once('error', () => done(null))
  srv.listen(`\\\\.\\pipe\\wholphin-web-native-${port}`, () => done(srv))
})
if (!lock && a.auto) process.exit(0)
// A stop.ps1 that ran while this watchdog run was getting the lock: honour its hold too.
if (a.auto && existsSync(holdPath)) process.exit(0)

const log = new RotatingLog(join(nativeDir, 'logs', String(port)), logMax, logFiles)
if (!lock) fail(`another supervisor already runs port ${port}; not starting a second one`, log)

let stopping = false
let child = null
let wake = null
let restarts = 0
let lastExit = null
let release = ''
const startedAt = new Date().toISOString()

/** Advisory: a failed write is logged, never thrown (writeJsonSafe retries while a reader blocks the rename). */
function saveState(extra = {}) {
  const ok = writeJsonSafe(statePath, {
    supervisorPid: process.pid,
    serverPid: child?.pid ?? null,
    port,
    release,
    startedAt,
    restarts,
    lastExit,
    node: process.version,
    ...extra,
  })
  if (!ok) log.write('[supervisor]', 'could not write the state file (status.ps1 and stop.ps1 may not see this supervisor)')
}
function removeQuietly(p) {
  try {
    rmSync(p, { force: true })
  } catch {
    // left behind: harmless, overwritten or ignored next time
  }
}

// Visible to stop.ps1 from here on, before anything slow happens.
saveState()
removeQuietly(stopPath)

let currentPointer = ''
try {
  if (existsSync(join(nativeDir, 'current'))) currentPointer = readFileSync(join(nativeDir, 'current'), 'utf8').trim()
} catch {
  // unreadable: handled below
}
release = a.release || currentPointer
if (!release || !/^[A-Za-z0-9._-]+$/.test(release)) {
  removeQuietly(statePath)
  fail('no release selected: build one (build-release.ps1) or pass --release', log)
}
const releaseDir = join(nativeDir, 'releases', release)
const serverJs = join(releaseDir, 'server.js')
if (!existsSync(serverJs) || !existsSync(join(releaseDir, 'dist', 'index.html'))) {
  removeQuietly(statePath)
  fail(`release ${release} is incomplete (server.js or dist/index.html missing)`, log)
}
try {
  if (!serverHasIpcShutdown(readFileSync(serverJs, 'utf8'))) {
    log.write('[supervisor]', `warning: release ${release} predates the IPC stop; it is killed on stop and can outlive a killed supervisor`)
  }
} catch {
  // checked again when it starts
}

if (unknown.length) log.write('[supervisor]', `ignoring unknown configuration keys: ${unknown.join(', ')}`)

// The server sees only its own settings: nothing from this account's environment can change them by accident.
const env = { ...process.env }
// Windows environment names are case-insensitive; the copy is a plain object, so match without case.
for (const k of Object.keys(env)) if ([...SERVER_KEYS, 'DIST_DIR', 'NODE_ENV'].includes(k.toUpperCase())) delete env[k]
for (const k of SERVER_KEYS) if (cfg[k] !== undefined && cfg[k] !== '') env[k] = cfg[k]
env.PORT = String(port)
if (!env.HOST) env.HOST = '127.0.0.1'
env.DIST_DIR = join(releaseDir, 'dist')
env.NODE_ENV = 'production'
if (!/^(127\.\d+\.\d+\.\d+|::1|localhost)$/.test(env.HOST)) log.write('[supervisor]', 'warning: HOST is not a loopback address; the server is reachable from the network')

function requestStop(reason) {
  if (stopping) return
  stopping = true
  log.write('[supervisor]', `stop requested (${reason})`)
  if (child && child.exitCode === null) {
    try {
      child.send('shutdown')
    } catch {
      // no IPC channel (older release): fall through to the kill below
    }
    setTimeout(() => {
      if (child && child.exitCode === null) {
        log.write('[supervisor]', `server did not exit within ${STOP_GRACE_MS / 1000} s; killing it`)
        child.kill()
      }
    }, STOP_GRACE_MS).unref()
  }
  wake?.()
}

setInterval(() => {
  if (existsSync(stopPath)) requestStop('stop request file')
}, 500)
process.on('SIGINT', () => requestStop('SIGINT'))
process.on('SIGBREAK', () => requestStop('SIGBREAK'))
process.on('SIGTERM', () => requestStop('SIGTERM'))

function lines(stream, onLine) {
  let buf = ''
  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    buf += chunk
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      onLine(buf.slice(0, i).replace(/\r$/, ''))
      buf = buf.slice(i + 1)
    }
    if (buf.length > 8192) {
      onLine(buf)
      buf = ''
    }
  })
  stream.on('end', () => {
    if (buf) onLine(buf)
  })
}

function runOnce() {
  return new Promise((done) => {
    let settled = false
    const finish = (code, signal) => {
      if (settled) return
      settled = true
      done({ code, signal })
    }
    try {
      child = spawn(process.execPath, [serverJs], {
        cwd: releaseDir,
        env,
        stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
        windowsHide: true,
      })
    } catch (e) {
      log.write('[supervisor]', `could not start the server: ${e instanceof Error ? e.message : String(e)}`)
      child = null
      finish(null, 'spawn-error')
      return
    }
    child.on('error', (e) => {
      log.write('[supervisor]', `could not start the server: ${e.message}`)
      finish(null, 'spawn-error')
    })
    lines(child.stdout, (l) => log.write('[out]', l))
    lines(child.stderr, (l) => log.write('[err]', l))
    child.on('exit', (code, signal) => finish(code, signal))
    saveState()
    log.write('[supervisor]', `server started: pid ${child.pid}, release ${release}, port ${port}`)
  })
}

async function main() {
  log.write('[supervisor]', `supervisor ${process.pid} up (node ${process.version})`)
  let delay = BACKOFF_FIRST_MS
  while (!stopping) {
    const t0 = Date.now()
    const { code, signal } = await runOnce()
    lastExit = { code, signal, at: new Date().toISOString() }
    if (stopping) {
      log.write('[supervisor]', `server stopped (exit ${code ?? signal})`)
      break
    }
    if (Date.now() - t0 >= STABLE_MS) delay = BACKOFF_FIRST_MS
    restarts++
    child = null
    saveState({ waitingMs: delay })
    log.write('[supervisor]', `server exited unexpectedly (exit ${code ?? signal}); restart ${restarts} in ${delay / 1000} s`)
    await new Promise((r) => {
      const t = setTimeout(r, delay)
      wake = () => {
        clearTimeout(t)
        r()
      }
    })
    wake = null
    delay = Math.min(delay * 2, BACKOFF_MAX_MS)
  }
  removeQuietly(statePath)
  removeQuietly(stopPath)
  log.write('[supervisor]', 'supervisor exiting')
  process.exit(0)
}

main().catch((e) => {
  // Not reached through state or log writes (both swallow their errors); a real bug ends here.
  log.write('[supervisor]', `supervisor failed: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
})
