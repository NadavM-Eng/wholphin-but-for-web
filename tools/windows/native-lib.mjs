// Pure helpers of the Windows-native hosting scripts (configuration parser, size-capped log, safe state writer,
// release picker, lockfile check), shared by supervise.mjs, native-cli.mjs and their unit tests; no side effects on import.

import * as nodeFs from 'node:fs'
import { join } from 'node:path'

/** Settings the server itself reads (server/config.ts). */
export const SERVER_KEYS = [
  'JELLYFIN_URL', 'SEERR_URL', 'SERVER_NAME', 'PORT', 'HOST', 'TRUST_PROXY', 'HSTS', 'CSP_EXTRA_ORIGINS', 'MAX_BODY_MB', 'SEERR_TIMEOUT_SECONDS', 'ACCESS_LOG',
  // sign-up with approval and password resets (server/config.ts): without them here the supervisor drops them and sign-up stays off
  'SIGNUP_ENABLED', 'DATA_DIR', 'SIGNUP_SECRET', 'SIGNUP_PUBLIC_URL', 'JELLYFIN_INTERNAL_URL',
  // "Someone wants to sign in as you" (server/qcPopup/): off unless set
  'QC_POPUP_ENABLED',
  // one-tap QR sign-in at home (server/qcPopup/qrRoutes.ts): off unless set, after the owner confirms the home IPv4 is its own
  'QC_ONE_TAP', 'QC_HOME_NAME', 'QC_HOME_INTERFACES',
  // Request content without a Seerr sign-in (server/seerrAccess/): off unless set; SEERR_API_KEY is optional (the admin panel can set one, sealed with SIGNUP_SECRET)
  'SEERR_SERVER_MODE', 'SEERR_API_KEY',
  // settings that follow each person, and default settings and presets for everyone (server/settings/): off unless set
  'SETTINGS_SYNC_ENABLED', 'SETTINGS_DEFAULTS_ENABLED',
]
/** Settings only the Windows scripts read. */
export const NATIVE_KEYS = ['NATIVE_LOG_MAX_MB', 'NATIVE_LOG_FILES', 'NATIVE_NODE']
const KNOWN = [...SERVER_KEYS, ...NATIVE_KEYS]

export class ConfigFileError extends Error {}

/**
 * KEY=VALUE lines, # comments, optional matching quotes, UTF-8 with or without BOM. The one parser of the
 * configuration file: the PowerShell scripts call it through native-cli.mjs, so both sides always read the same.
 * Refuses UTF-16 (a file written by PowerShell 5.1's `>`/Out-File) and a known key spelled in another case, both of
 * which would otherwise drop settings silently. Returns the values and the names of unknown keys.
 */
export function parseEnvFile(input) {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input
  if ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff) || buf.includes(0)) {
    throw new ConfigFileError('the configuration file is UTF-16 or contains NUL bytes; save it as UTF-8')
  }
  const text = buf.toString('utf8').replace(/^﻿/, '')
  const config = {}
  const unknown = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) value = value.slice(1, -1)
    if (!KNOWN.includes(key)) {
      const match = KNOWN.find((k) => k.toLowerCase() === key.toLowerCase())
      if (match) throw new ConfigFileError(`configuration key ${key} must be written ${match}`)
      unknown.push(key)
    }
    config[key] = value
  }
  return { config, unknown }
}

/** Host name for the health check URL, from the HOST the server binds. */
export function healthHost(host) {
  const h = (host ?? '').trim()
  if (!h || h === '0.0.0.0') return '127.0.0.1'
  if (h === '::' || h === '::1') return '[::1]'
  if (h.includes(':')) return `[${h}]`
  return h
}

/** Whether a bundled server.js stops on the supervisor's IPC request (server/index.ts after the Windows-native work). */
export function serverHasIpcShutdown(serverJsText) {
  return /process\.on\(\s*["']disconnect["']/.test(serverJsText)
}

const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/**
 * Writes JSON through a temporary file and a rename, retrying while a reader blocks the rename, then falling back to
 * writing the file in place. Never throws: the state file is advisory and must never stop the server.
 */
export function writeJsonSafe(path, value, fs = nodeFs, { attempts = 5, delayMs = 50 } = {}) {
  const text = JSON.stringify(value, null, 2)
  const tmp = `${path}.${process.pid}.tmp`
  try {
    fs.writeFileSync(tmp, text)
  } catch {
    return false
  }
  for (let i = 0; i < attempts; i++) {
    try {
      fs.renameSync(tmp, path)
      return true
    } catch {
      if (i < attempts - 1) sleepSync(delayMs)
    }
  }
  try {
    fs.rmSync(tmp, { force: true })
  } catch {
    // left for the next write to overwrite
  }
  try {
    fs.writeFileSync(path, text)
    return true
  } catch {
    return false
  }
}

/**
 * Appends lines to <dir>/server.log. Past maxBytes the file is copied to server.log.1 (older copies shift up, the
 * oldest is dropped) and then truncated in place (copy-truncate), so a reader holding server.log open cannot block
 * rotation. Disk use stays below (1 + files) x maxBytes; no write error is ever thrown to the caller.
 */
export class RotatingLog {
  constructor(dir, maxBytes, files, fs = nodeFs) {
    this.fs = fs
    this.maxBytes = maxBytes
    this.files = files
    this.path = join(dir, 'server.log')
    this.fd = null
    this.size = 0
    this.dropped = 0
    try {
      fs.mkdirSync(dir, { recursive: true })
    } catch {
      // open() below reports nothing either: logging is best effort
    }
    this.open()
  }

  open() {
    try {
      if (this.fd !== null) this.fs.closeSync(this.fd)
    } catch {
      // already closed
    }
    this.fd = null
    try {
      // Not 'a': an append-only handle on Windows cannot be truncated. Writes go to an explicit position instead.
      this.fd = this.fs.openSync(this.path, nodeFs.constants.O_WRONLY | nodeFs.constants.O_CREAT)
      this.size = this.fs.fstatSync(this.fd).size
    } catch {
      this.fd = null
    }
  }

  rotate() {
    const fs = this.fs
    try {
      fs.rmSync(`${this.path}.${this.files}`, { force: true })
    } catch {
      // held open: overwritten by the shift below when possible
    }
    for (let i = this.files - 1; i >= 1; i--) {
      try {
        if (fs.existsSync(`${this.path}.${i}`)) fs.renameSync(`${this.path}.${i}`, `${this.path}.${i + 1}`)
      } catch {
        // one old copy held open: the next copy overwrites it, the cap still holds
      }
    }
    let copied = true
    try {
      fs.copyFileSync(this.path, `${this.path}.1`)
    } catch {
      copied = false
    }
    try {
      fs.ftruncateSync(this.fd, 0)
      this.size = 0
    } catch {
      // cannot truncate (file replaced?): start a fresh handle
      this.open()
    }
    return copied
  }

  write(source, text, now = new Date()) {
    const max = 8192
    const line = `${now.toISOString()} ${source} ${text.length > max ? `${text.slice(0, max)} [line cut]` : text}\n`
    const bytes = Buffer.from(line, 'utf8')
    if (this.fd === null) this.open()
    if (this.fd === null) return
    if (this.size > 0 && this.size + bytes.length > this.maxBytes) {
      const copied = this.rotate()
      if (this.fd === null) return
      if (!copied) this.writeRaw(Buffer.from(`${now.toISOString()} [supervisor] log rotation could not keep a copy; earlier lines were dropped\n`))
    }
    // Hard cap: if even truncating failed, drop lines rather than let the file grow.
    if (this.size + bytes.length > this.maxBytes * 2) {
      this.dropped++
      return
    }
    this.writeRaw(bytes)
  }

  writeRaw(bytes) {
    try {
      this.fs.writeSync(this.fd, bytes, 0, bytes.length, this.size)
      this.size += bytes.length
    } catch {
      // disk full or handle lost: drop the line, try a fresh handle next time
      this.dropped++
      this.open()
    }
  }
}

/**
 * The release update.ps1 takes when none is named: a complete, clean (not -AllowDirty) build of the checked-out
 * commit. Never "the newest build", which could be an older -Ref build or a dirty one. Null when there is none.
 */
export function pickRelease(releases, headCommit) {
  const candidates = releases.filter((r) => r.valid && !r.dirty && r.commit && headCommit && r.commit === headCommit)
  if (!candidates.length) return null
  candidates.sort((x, y) => String(x.builtAt).localeCompare(String(y.builtAt)))
  return candidates.at(-1).name
}

/**
 * Differences between a commit's package-lock.json and what npm actually installed (node_modules/.package-lock.json).
 * Optional packages absent from node_modules (other platforms' binaries) are fine. Returns at most `limit` lines.
 */
export function compareLockfiles(exportedLock, installedLock, limit = 10) {
  const want = exportedLock?.packages ?? {}
  const have = installedLock?.packages ?? {}
  const problems = []
  const add = (s) => {
    if (problems.length < limit) problems.push(s)
  }
  for (const [path, w] of Object.entries(want)) {
    if (path === '' || !path.startsWith('node_modules/')) continue
    const h = have[path]
    if (!h) {
      if (!w.optional && !w.peer) add(`${path}: in the commit's lockfile, not installed`)
      continue
    }
    if (w.version !== h.version) add(`${path}: commit wants ${w.version}, installed ${h.version}`)
    else if (w.integrity && h.integrity && w.integrity !== h.integrity) add(`${path}: integrity differs`)
  }
  for (const path of Object.keys(have)) {
    if (path.startsWith('node_modules/') && !want[path]) add(`${path}: installed, not in the commit's lockfile`)
  }
  return problems
}
