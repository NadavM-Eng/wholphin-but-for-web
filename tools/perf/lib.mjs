// Shared helpers for the perf scripts: test-server sign-in, signed-in Edge contexts, CDP traffic capture and OS process sampling.
import { chromium } from 'playwright'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const OUT = path.join(REPO, 'shots/out/perf')
mkdirSync(OUT, { recursive: true })

/** The perf side instance (tools/perf/README in AGENT-NOTES): live release, port 8093, test server 8097. */
export const APP = process.env.PERF_APP_URL ?? 'http://127.0.0.1:8093'

function readEnvLocal() {
  const out = {}
  const f = path.join(REPO, '.env.local')
  if (!existsSync(f)) return out
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return out
}
const ENV = readEnvLocal()
/** Throwaway test Jellyfin only (port 8097); credentials never leave this process except to that server. */
export const TS = {
  url: (process.env.TESTSRV_URL ?? ENV.TESTSRV_URL ?? 'http://localhost:8097').replace(/\/+$/, ''),
  user: ENV.TESTSRV_USER,
  pw: ENV.TESTSRV_PASSWORD,
  admin: ENV.TESTSRV_ADMIN_USER,
  adminPw: ENV.TESTSRV_ADMIN_PASSWORD,
}
if (!/^http:\/\/(localhost|127\.0\.0\.1):8097$/.test(TS.url)) throw new Error('perf scripts only run against the throwaway server on 8097')

export const authHeader = (deviceId, token) =>
  `MediaBrowser Client="Wholphin Web", Device="Edge on Windows", DeviceId="${deviceId}", Version="perf"${token ? `, Token="${token}"` : ''}`

/** Signs in through the API (same call the app's login makes) and returns { token, user, serverInfo, deviceId }. */
export async function signIn(kind = 'user', client = 'wholphin') {
  const deviceId = client === 'wholphin' ? `wholphin-perf-${kind}` : `wholphin-perf-${client}-${kind}`
  const [name, pw] = kind === 'admin' ? [TS.admin, TS.adminPw] : [TS.user, TS.pw]
  const r = await fetch(`${TS.url}/Users/AuthenticateByName`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: authHeader(deviceId) },
    body: JSON.stringify({ Username: name, Pw: pw }),
  })
  if (!r.ok) throw new Error(`sign-in failed: ${r.status}`)
  const j = await r.json()
  const info = await (await fetch(`${TS.url}/System/Info/Public`)).json()
  return { token: j.AccessToken, user: j.User, serverInfo: info, deviceId }
}

export async function jf(sess, pathAndQuery, init = {}) {
  const r = await fetch(`${TS.url}${pathAndQuery}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: authHeader(sess.deviceId, sess.token), ...(init.headers ?? {}) },
  })
  if (!r.ok) throw new Error(`${pathAndQuery}: ${r.status}`)
  const t = await r.text()
  return t ? JSON.parse(t) : null
}

/** localStorage content that makes the app start signed in (format of src/stores/session.ts, persist version 1). */
export function sessionStorageInit(sess) {
  const sid = sess.serverInfo.Id.toLowerCase().replace(/-/g, '')
  const uid = sess.user.Id.toLowerCase().replace(/-/g, '')
  const state = {
    servers: { [sid]: { id: sid, name: sess.serverInfo.ServerName, url: process.env.PERF_JF_PUBLIC_URL ?? TS.url, version: sess.serverInfo.Version, lastUsed: Date.now() } },
    users: {
      [`${sid}:${uid}`]: {
        id: uid,
        serverId: sid,
        name: sess.user.Name,
        accessToken: sess.token,
        primaryImageTag: null,
        pin: null,
        requireLogin: false,
        lastUsed: Date.now(),
      },
    },
    mostRecent: { serverId: sid, userId: uid },
  }
  return { 'wholphin.deviceId': sess.deviceId, 'wholphin.session.v1': JSON.stringify({ state, version: 1 }) }
}

export async function launchEdge(extraArgs = []) {
  // PERF_WAN=1: through tools/perf/wanproxy.mjs, whose certificate is self-signed
  const wan = process.env.PERF_WAN ? ['--ignore-certificate-errors'] : []
  return chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio', ...wan, ...extraArgs] })
}

/** Launches headless Edge with a unique marker flag and returns { browser, pid } (pid = the browser's root process). */
export async function launchEdgeWithPid(extraArgs = []) {
  const tag = `perf${Date.now()}`
  const browser = await launchEdge([`--wholphin-perf-tag=${tag}`, ...extraArgs])
  const out = execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${tag}*' -and $_.CommandLine -notlike '*--type=*' } | ForEach-Object { $_.ProcessId }`], { encoding: 'utf8' })
  const pid = Number(out.trim().split(/\s+/)[0])
  if (!pid) throw new Error('browser pid not found')
  return { browser, pid }
}

/** New context whose first page load already has the session in localStorage (only on the app's origin). */
export async function signedInContext(browser, sess, origin = APP) {
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 } })
  const kv = sessionStorageInit(sess)
  await ctx.addInitScript(
    ({ kv, origin }) => {
      if (location.origin !== origin) return
      try {
        if (!localStorage.getItem('wholphin.session.v1')) for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v)
      } catch {}
    },
    { kv, origin: new URL(origin).origin },
  )
  return ctx
}

/** Records every request of a page through CDP: url, host, type, status, encoded (wire) bytes, from cache. */
export async function trafficRecorder(page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  const reqs = new Map()
  const done = []
  cdp.on('Network.requestWillBeSent', (e) => {
    reqs.set(e.requestId, { wall: Date.now(), url: e.request.url, method: e.request.method, type: e.type, t0: e.timestamp, postBytes: e.request.postData?.length ?? 0, headers: e.request.headers })
  })
  cdp.on('Network.responseReceived', (e) => {
    const r = reqs.get(e.requestId)
    if (r) Object.assign(r, { status: e.response.status, fromCache: e.response.fromDiskCache || e.response.fromServiceWorker || e.response.fromPrefetchCache, mime: e.response.mimeType })
  })
  cdp.on('Network.requestServedFromCache', (e) => {
    const r = reqs.get(e.requestId)
    if (r) r.fromCache = true
  })
  cdp.on('Network.loadingFinished', (e) => {
    const r = reqs.get(e.requestId)
    if (r) {
      r.bytes = e.encodedDataLength
      r.t1 = e.timestamp
      r.wallEnd = Date.now()
      done.push(r)
    }
  })
  cdp.on('Network.loadingFailed', (e) => {
    const r = reqs.get(e.requestId)
    if (r) {
      r.failed = e.errorText
      r.t1 = e.timestamp
      done.push(r)
    }
  })
  // bytes as they arrive (also for long-running media requests that never finish)
  const rx = { bytes: 0 }
  cdp.on('Network.dataReceived', (e) => (rx.bytes += e.encodedDataLength || e.dataLength || 0))
  const ws = []
  cdp.on('Network.webSocketCreated', (e) => ws.push({ url: e.url, frames: 0, bytes: 0 }))
  cdp.on('Network.webSocketFrameSent', (e) => {
    const w = ws.at(-1)
    if (w) {
      w.frames++
      w.bytes += e.response.payloadData.length
    }
  })
  return {
    cdp,
    rx,
    all: () => [...reqs.values()],
    finished: () => done.slice(),
    ws,
    reset: () => (reqs.clear(), (done.length = 0)),
    /** resolves when no request has been in flight for `quietMs`; returns the time of the last finish */
    async quiet(quietMs = 1000, maxMs = 30000) {
      const start = Date.now()
      let last = Date.now()
      let n = -1
      while (Date.now() - start < maxMs) {
        // a worker's script never reports loadingFinished (nor a response) to the page target: a request that has
        // been open for 5 s without any answer no longer blocks "quiet"
        const now = Date.now()
        const inflight = [...reqs.values()].filter((r) => r.t1 === undefined && (r.status === undefined ? now - r.wall < 5000 : false) && r.type !== 'Media' && r.type !== 'WebSocket' && r.type !== 'EventSource').length
        const c = done.length
        if (inflight > 0 || c !== n) {
          n = c
          last = Date.now()
        } else if (Date.now() - last >= quietMs) {
          // the moment the last response finished (not when we noticed the quiet)
          const ends = done.map((r) => r.wallEnd ?? 0)
          return ends.length ? Math.max(...ends) : last
        }
        await new Promise((r) => setTimeout(r, 100))
      }
      return null
    },
  }
}

/** All process ids under `rootPid` (inclusive), from one WMI snapshot. */
export function processTree(rootPid) {
  const out = execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$($_.Name)" }'], { encoding: 'utf8' })
  const rows = out.trim().split(/\r?\n/).map((l) => l.split(','))
  const kids = new Map()
  for (const [p, pp] of rows) (kids.get(pp) ?? kids.set(pp, []).get(pp)).push(p)
  const seen = new Set([String(rootPid)])
  const q = [String(rootPid)]
  while (q.length) {
    for (const k of kids.get(q.shift()) ?? []) {
      if (!seen.has(k)) {
        seen.add(k)
        q.push(k)
      }
    }
  }
  return [...seen].map(Number)
}

/**
 * Starts tools/perf/sample.ps1 in the background: once a second it writes CPU %, working set, private bytes,
 * handles and GPU engine utilisation (3D, video decode, copy...) summed over the process tree of `rootPid`.
 * Returns { stop(): Promise<rows[]> }.
 */
export function startSampler(rootPid, label, intervalMs = 1000) {
  const csv = path.join(OUT, 'raw', `${label}.csv`)
  mkdirSync(path.dirname(csv), { recursive: true })
  const ps = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(REPO, 'tools/perf/sample.ps1'), '-RootPid', String(rootPid), '-Out', csv, '-IntervalMs', String(intervalMs)], { stdio: 'ignore', windowsHide: true })
  return {
    csv,
    async stop() {
      writeFileSync(csv + '.stop', '')
      await new Promise((r) => {
        const t = setTimeout(() => (ps.kill(), r()), 8000)
        ps.on('exit', () => (clearTimeout(t), r()))
      })
      return readCsv(csv)
    },
  }
}

export function readCsv(file) {
  if (!existsSync(file)) return []
  const [head, ...lines] = readFileSync(file, 'utf8').trim().split(/\r?\n/)
  const keys = head.split(',')
  return lines.map((l) => Object.fromEntries(l.split(',').map((v, i) => [keys[i], Number(v)])))
}

export const stats = (xs) => {
  const a = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q)
  if (!a.length) return { n: 0 }
  const q = (f) => a[Math.min(a.length - 1, Math.floor(f * (a.length - 1) + 0.5))]
  return { n: a.length, min: a[0], median: q(0.5), p90: q(0.9), max: a.at(-1), mean: a.reduce((s, x) => s + x, 0) / a.length }
}

export function save(name, data) {
  const f = path.join(OUT, name)
  mkdirSync(path.dirname(f), { recursive: true })
  writeFileSync(f, JSON.stringify(data, null, 1))
  return f
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Memory of each process under `rootPid`: kind from Chromium's --type= flag (browser, renderer, gpu-process, utility). */
export function processBreakdown(rootPid) {
  const pids = new Set(processTree(rootPid))
  const ps = 'Get-CimInstance Win32_Process | ForEach-Object { $p = Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; if ($p) { "$($_.ProcessId)`t$([math]::Round($p.WorkingSet64/1MB,1))`t$([math]::Round($p.PrivateMemorySize64/1MB,1))`t$($_.CommandLine)" } }'
  const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 64 << 20 })
  return out
    .trim()
    .split(/\r?\n/)
    .map((l) => l.split('\t'))
    .filter(([p]) => pids.has(Number(p)))
    .map(([p, ws, priv, cmd]) => ({ pid: Number(p), kind: /--type=([\w-]+)/.exec(cmd ?? '')?.[1] ?? 'main', sub: /--utility-sub-type=([\w.]+)/.exec(cmd ?? '')?.[1] ?? null, wsMB: Number(ws), privMB: Number(priv) }))
}
