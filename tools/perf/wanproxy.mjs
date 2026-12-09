// A local "far away" network for start-up tests: HTTPS + HTTP/2 reverse proxies (like the public site behind its reverse proxy) that add a fixed round-trip delay to every request, CORS preflights included, and can cap the download rate.
//   node tools/perf/wanproxy.mjs [rttMs=60] [mbit=0 (no cap)]
//   PERF_SLOW="/Users/Me=25000,/UserItems/Resume=6700" adds server time to Jellyfin requests whose path ends with
//   (or contains) the given text, like a busy server (preflights are not delayed: Jellyfin answers those itself).
// Proxies https://localhost:8443 -> http://127.0.0.1:8093 (the app) and https://localhost:8444 -> http://localhost:8097 (test Jellyfin).
// The certificate is self-signed (shots/out/perf/certs): browsers need --ignore-certificate-errors. Stop with Ctrl+C or by killing it.
import http from 'node:http'
import http2 from 'node:http2'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { OUT } from './lib.mjs'

const RTT = Number(process.argv[2] ?? 60)
const MBIT = Number(process.argv[3] ?? 0)
const SLOW = (process.env.PERF_SLOW ?? '')
  .split(',')
  .filter(Boolean)
  .map((p) => p.split('='))
  .map(([path, ms]) => ({ path, ms: Number(ms) }))
const dir = path.join(OUT, 'certs')
mkdirSync(dir, { recursive: true })
const key = path.join(dir, 'key.pem')
const cert = path.join(dir, 'cert.pem')
if (!existsSync(cert)) {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '30', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' })
}
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'http2-settings', 'host'])
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function proxy(listenPort, target) {
  const t = new URL(target)
  const server = http2.createSecureServer({ key: readFileSync(key), cert: readFileSync(cert), allowHTTP1: true }, async (req, res) => {
    // half the round trip before the server sees the request, half before the browser sees the answer
    await sleep(RTT / 2)
    if (target.endsWith(':8097') && req.method !== 'OPTIONS') {
      const p = req.url.split('?')[0]
      const slow = SLOW.find((s) => p.includes(s.path))
      if (slow) await sleep(slow.ms)
    }
    const headers = {}
    for (const [k, v] of Object.entries(req.headers)) if (!k.startsWith(':') && !HOP.has(k)) headers[k] = v
    headers.host = t.host
    const up = http.request({ host: t.hostname, port: t.port, method: req.method, path: req.url, headers }, async (ur) => {
      await sleep(RTT / 2)
      const out = {}
      for (const [k, v] of Object.entries(ur.headers)) if (!HOP.has(k)) out[k] = v
      res.writeHead(ur.statusCode ?? 502, out)
      if (!MBIT) return ur.pipe(res)
      // a download cap per response: pace chunks at MBIT
      const bps = (MBIT * 1e6) / 8
      for await (const chunk of ur) {
        res.write(chunk)
        await sleep((chunk.length / bps) * 1000)
      }
      res.end()
    })
    up.on('error', () => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
    req.pipe(up)
  })
  server.listen(listenPort, '127.0.0.1')
  return server
}

proxy(8443, 'http://127.0.0.1:8093')
proxy(8444, 'http://localhost:8097')
console.log(`wanproxy: https://localhost:8443 -> app, https://localhost:8444 -> Jellyfin; ${RTT} ms per round trip${MBIT ? `, ${MBIT} Mbit/s per response` : ''}`)
