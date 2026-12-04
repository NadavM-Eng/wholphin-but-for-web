// Compares two running copies of the production server request by request (for example the Windows-native one and
// the Docker container) and prints every difference in status, caching, security headers, compression and body.
//
//   node tools/windows/parity.mjs --a http://127.0.0.1:8091 --b http://127.0.0.1:8090 [--label-a native] [--label-b container]
//        [--hsts-flipped http://127.0.0.1:8092] [--assets-dir <release>/dist/assets] [--only-differences]
//
// Read-only: GET/HEAD requests, plus two POSTs that the server itself refuses before anything is forwarded
// (static 405, Seerr cross-origin 403). Configured addresses are never printed: values that depend on the
// configuration (the Jellyfin origin in the Content-Security-Policy, /config.json values, Seerr's answer) are
// compared, and only "same" or "differs" is shown for them. Exit code 1 when a difference is not explained by
// configuration.

import { createHash } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { request } from 'node:http'
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib'

function args(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue
    out[argv[i].slice(2)] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : 'true'
  }
  return out
}
const a = args(process.argv.slice(2))
if (!a.a || !a.b) {
  console.error('usage: node parity.mjs --a <base url> --b <base url> [--label-a A] [--label-b B] [--hsts-off <base url>]')
  process.exit(2)
}
const LA = a['label-a'] ?? 'A'
const LB = a['label-b'] ?? 'B'

function send(base, path, { method = 'GET', headers = {} } = {}) {
  const b = new URL(base)
  return new Promise((resolve, reject) => {
    // The path goes out as written: new URL() would normalise the encoded traversal attempts away.
    const opts = { hostname: b.hostname, port: b.port || 80, path, method, headers: { 'user-agent': 'wholphin-parity', ...headers }, timeout: 15000 }
    const req = request(opts, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        const raw = Buffer.concat(chunks)
        const enc = res.headers['content-encoding']
        let body = raw
        try {
          if (enc === 'gzip') body = gunzipSync(raw)
          else if (enc === 'br') body = brotliDecompressSync(raw)
          else if (enc === 'deflate') body = inflateSync(raw)
        } catch {
          body = raw
        }
        resolve({ status: res.statusCode, headers: res.headers, raw, body })
      })
    })
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    req.end()
  })
}

const sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12)
/** Origins in a CSP come from the configuration (Jellyfin, extra origins): mask them, keep the structure. */
const maskCsp = (v) => (v ? v.replace(/\b(?:https?|wss?):\/\/(?!image\.tmdb\.org\b)[^\s;]+/g, '<configured-origin>') : v)

const rows = []
let unexplained = 0
/**
 * kind: 'value' prints both values; 'private' prints only same/differs (configuration-derived);
 * 'expected' prints values but a difference is expected (per-build: ETag, Last-Modified, file hashes).
 */
function row(check, va, vb, kind = 'value', note = '') {
  const same = va === vb
  let shownA = va ?? '(none)'
  let shownB = vb ?? '(none)'
  if (kind === 'private') {
    shownA = va === undefined ? '(none)' : '(set)'
    shownB = vb === undefined ? '(none)' : '(set)'
  }
  let verdict = same ? 'same' : kind === 'value' ? 'DIFFERS' : 'differs (config/build)'
  if (!same && kind === 'value') unexplained++
  rows.push({ check, a: String(shownA), b: String(shownB), verdict, note })
}

const SEC = ['x-content-type-options', 'referrer-policy', 'permissions-policy', 'cross-origin-opener-policy', 'x-powered-by', 'strict-transport-security']

async function pair(path, opts) {
  const [ra, rb] = await Promise.all([send(a.a, path, opts), send(a.b, path, opts)])
  return [ra, rb]
}

function compareCommon(label, ra, rb, { cacheKind = 'value', bodyKind = 'value' } = {}) {
  row(`${label}: status`, ra.status, rb.status)
  row(`${label}: content-type`, ra.headers['content-type'], rb.headers['content-type'])
  row(`${label}: cache-control`, ra.headers['cache-control'], rb.headers['cache-control'], cacheKind)
  row(`${label}: content-encoding`, ra.headers['content-encoding'], rb.headers['content-encoding'])
  row(`${label}: vary`, ra.headers.vary, rb.headers.vary)
  for (const h of SEC) row(`${label}: ${h}`, ra.headers[h], rb.headers[h])
  const ca = ra.headers['content-security-policy']
  const cb = rb.headers['content-security-policy']
  row(`${label}: CSP (configured origins masked)`, maskCsp(ca), maskCsp(cb))
  if (ca !== cb) row(`${label}: CSP (exact)`, ca, cb, 'private')
  row(`${label}: body sha256`, sha(ra.body), sha(rb.body), bodyKind)
}

const gz = { headers: { 'accept-encoding': 'gzip, deflate, br' } }

async function main() {
  // health
  let [ra, rb] = await pair('/healthz')
  compareCommon('/healthz', ra, rb)

  // runtime configuration: keys and whether the values agree, never the values
  ;[ra, rb] = await pair('/config.json')
  row('/config.json: status', ra.status, rb.status)
  row('/config.json: cache-control', ra.headers['cache-control'], rb.headers['cache-control'])
  const ja = JSON.parse(ra.body.toString('utf8') || '{}')
  const jb = JSON.parse(rb.body.toString('utf8') || '{}')
  row('/config.json: keys', Object.keys(ja).sort().join(','), Object.keys(jb).sort().join(','))
  for (const k of new Set([...Object.keys(ja), ...Object.keys(jb)])) row(`/config.json: ${k} value`, ja[k], jb[k], 'private')

  // index page, compressed
  ;[ra, rb] = await pair('/', gz)
  compareCommon('/ (index, gzip/br accepted)', ra, rb, { bodyKind: 'expected' })
  row('/: etag present', String(!!ra.headers.etag), String(!!rb.headers.etag))
  row('/: last-modified present', String(!!ra.headers['last-modified']), String(!!rb.headers['last-modified']))
  const indexA = ra.body
  const indexB = rb.body

  // a hashed asset: the main script each index names
  const asset = (html) => /src="(\/assets\/[^"]+\.js)"/.exec(html.toString('utf8'))?.[1]
  const assetA = asset(indexA)
  const assetB = asset(indexB)
  if (!assetA || !assetB) {
    // Without a script the asset checks below would quietly compare "/" again.
    rows.push({ check: 'main script named in the index', a: String(assetA ?? '(none)'), b: String(assetB ?? '(none)'), verdict: 'NOT FOUND', note: 'asset checks skipped' })
    unexplained++
  } else {
    await assetChecks(assetA, assetB)
  }

  // hashed files present on both sides (same name = same source): same bytes and same headers, wherever built
  if (a['assets-dir']) await sameNameAssets(a['assets-dir'])
  await rest(indexA, indexB)
}

async function assetChecks(assetA, assetB) {
  row('index names the same main script', assetA, assetB, 'expected', 'equal when both run the same commit')
  const [aa, ab] = await Promise.all([send(a.a, assetA, gz), send(a.b, assetB, gz)])
  compareCommon('hashed asset (gzip/br accepted)', aa, ab, { bodyKind: assetA === assetB ? 'value' : 'expected' })
  const [ia, ib] = await Promise.all([send(a.a, assetA), send(a.b, assetB)])
  row('hashed asset, no accept-encoding: content-encoding', ia.headers['content-encoding'], ib.headers['content-encoding'])
  row('hashed asset, no accept-encoding: content-length = body', String(Number(ia.headers['content-length']) === ia.raw.length), String(Number(ib.headers['content-length']) === ib.raw.length))
  const [ha, hb] = await Promise.all([send(a.a, assetA, { method: 'HEAD' }), send(a.b, assetB, { method: 'HEAD' })])
  row('hashed asset HEAD: status', ha.status, hb.status)
  row('hashed asset HEAD: empty body', String(ha.raw.length === 0), String(hb.raw.length === 0))
  const [ea, eb] = await Promise.all([
    send(a.a, assetA, { headers: { 'if-none-match': aa.headers.etag ?? '' } }),
    send(a.b, assetB, { headers: { 'if-none-match': ab.headers.etag ?? '' } }),
  ])
  row('hashed asset with its own ETag: status (304)', ea.status, eb.status)
  row('hashed asset 304: cache-control', ea.headers['cache-control'], eb.headers['cache-control'])
}

async function sameNameAssets(dir) {
  const names = readdirSync(dir).filter((n) => /\.(js|css|wasm|woff2)$/.test(n)).sort()
  let servedA = 0
  let both = 0
  let sameBytes = 0
  let sameHeaders = 0
  const firstDiff = []
  for (const n of names) {
    const [fa, fb] = await Promise.all([send(a.a, `/assets/${n}`, gz), send(a.b, `/assets/${n}`, gz)])
    if (fa.status === 200) servedA++
    if (fa.status !== 200 || fb.status !== 200) continue
    both++
    if (fa.body.equals(fb.body)) sameBytes++
    else if (firstDiff.length < 3) firstDiff.push(n)
    const hk = (r) => ['content-type', 'cache-control', 'content-encoding', 'vary'].map((h) => r.headers[h]).join('|')
    if (hk(fa) === hk(fb)) sameHeaders++
  }
  // A must serve every file of its own release; B (another build) serves only those with the same name.
  rows.push({ check: `files of A's release served by A (of ${names.length})`, a: String(servedA), b: String(names.length), verdict: servedA === names.length ? 'same' : 'MISSING ON A', note: '' })
  if (servedA !== names.length) unexplained++
  if (both === 0) {
    rows.push({ check: 'assets of the same name on both', a: '0', b: '0', verdict: names.length ? 'NOT COMPARED' : 'no assets', note: 'no file name is served by both' })
    if (names.length) unexplained++
    return
  }
  rows.push({ check: `assets of the same name on both (of ${names.length})`, a: String(both), b: String(both), verdict: 'same', note: 'compared below' })
  row('  ... with identical bytes', String(sameBytes), String(both), 'value', firstDiff.length ? `first differing: ${firstDiff.join(', ')}` : '')
  row('  ... with identical type/cache/encoding headers', String(sameHeaders), String(both), 'value')
}

async function rest(indexA, indexB) {
  let ra, rb
  // small and mid-size static files: compression threshold, mime types
  for (const p of ['/favicon.svg', '/manifest.webmanifest', '/browser-check.js']) {
    ;[ra, rb] = await pair(p, gz)
    compareCommon(p, ra, rb, { bodyKind: 'expected' })
  }

  // single-page fallback
  ;[ra, rb] = await pair('/library/some-id/deep/link', gz)
  compareCommon('deep link (SPA fallback)', ra, rb, { bodyKind: 'expected' })
  row('deep link body = index body', String(ra.body.equals(indexA)), String(rb.body.equals(indexB)))
  ;[ra, rb] = await pair('/settings/', gz)
  row('trailing-slash route: status', ra.status, rb.status)
  row('trailing-slash route body = index body', String(ra.body.equals(indexA)), String(rb.body.equals(indexB)))

  // missing files and refused paths
  for (const p of ['/missing-file.js', '/assets/missing-0000.js', '/.env', '/%2e%2e/package.json', '/..%5cpackage.json', '/server.js', '/dist/index.html']) {
    ;[ra, rb] = await pair(p)
    row(`${p}: status`, ra.status, rb.status)
    row(`${p}: cache-control`, ra.headers['cache-control'], rb.headers['cache-control'])
    row(`${p}: x-content-type-options`, ra.headers['x-content-type-options'], rb.headers['x-content-type-options'])
    row(`${p}: body sha256`, sha(ra.body), sha(rb.body))
  }

  // methods
  ;[ra, rb] = await pair('/', { method: 'POST' })
  row('POST /: status', ra.status, rb.status)
  row('POST /: allow', ra.headers.allow, rb.headers.allow)

  // Seerr proxy (read-only status call; Seerr's answer can differ if the two point at different Seerrs)
  ;[ra, rb] = await pair('/seerr-proxy/api/v1/status')
  compareCommon('Seerr /api/v1/status', ra, rb, { bodyKind: 'private' })
  row('Seerr status: set-cookie', ra.headers['set-cookie']?.join(';'), rb.headers['set-cookie']?.join(';'), 'private')
  ;[ra, rb] = await pair('/seerr-proxy/')
  row('Seerr web UI path (refused): status', ra.status, rb.status)
  row('Seerr web UI path: body', ra.body.toString(), rb.body.toString())
  ;[ra, rb] = await pair('/seerr-proxy/api/v1/%2e%2e/status')
  row('Seerr encoded traversal: status', ra.status, rb.status)
  ;[ra, rb] = await pair('/seerr-proxy/api/v1/status', { method: 'POST', headers: { origin: 'http://cross-origin.invalid', 'content-type': 'application/json' } })
  row('Seerr cross-origin POST: status (refused locally)', ra.status, rb.status)
  row('Seerr cross-origin POST: body', ra.body.toString(), rb.body.toString())

  // HSTS: only on HTTPS as seen through the reverse proxy
  const https = { headers: { 'x-forwarded-proto': 'https' } }
  ;[ra, rb] = await pair('/healthz', https)
  row('HSTS (X-Forwarded-Proto: https)', ra.headers['strict-transport-security'], rb.headers['strict-transport-security'], 'expected', 'depends on HSTS in each configuration')
  ;[ra, rb] = await pair('/healthz')
  row('HSTS on plain http', ra.headers['strict-transport-security'], rb.headers['strict-transport-security'])
  if (a['hsts-flipped']) {
    // A second instance of A's release with the opposite HSTS setting: the header must flip with it.
    const [onA, flip] = await Promise.all([send(a.a, '/healthz', https), send(a['hsts-flipped'], '/healthz', https)])
    const va = onA.headers['strict-transport-security']
    const vf = flip.headers['strict-transport-security']
    const flipped = (va === undefined) !== (vf === undefined)
    rows.push({ check: 'HSTS flipped in the configuration (extra instance)', a: String(vf ?? '(none)'), b: String(rb.headers['strict-transport-security'] ?? '(none)'), verdict: flipped ? 'flips as configured' : 'DID NOT FLIP', note: `column ${LA} is the extra instance; ${LA} itself sends ${va ?? '(none)'}` })
    if (!flipped) unexplained++
    if ((vf ?? '') === (rb.headers['strict-transport-security'] ?? '')) rows.push({ check: 'HSTS: extra instance matches B', a: String(vf ?? '(none)'), b: String(rb.headers['strict-transport-security'] ?? '(none)'), verdict: 'same', note: '' })
  }

  // print
  const w = (k) => Math.min(60, Math.max(k.length, ...rows.map((r) => String(r[k === 'check' ? 'check' : k]).length)))
  const cw = w('check')
  const vw = 34
  const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
  console.log(`${'check'.padEnd(cw)} | ${cut(LA, vw).padEnd(vw)} | ${cut(LB, vw).padEnd(vw)} | verdict`)
  console.log(`${'-'.repeat(cw)}-+-${'-'.repeat(vw)}-+-${'-'.repeat(vw)}-+--------`)
  for (const r of rows) {
    if (a['only-differences'] && r.verdict === 'same') continue
    console.log(`${cut(r.check, cw).padEnd(cw)} | ${cut(r.a, vw).padEnd(vw)} | ${cut(r.b, vw).padEnd(vw)} | ${r.verdict}${r.note ? `  (${r.note})` : ''}`)
  }
  const diffs = rows.filter((r) => r.verdict !== 'same')
  console.log(`\n${rows.length} checks, ${rows.length - diffs.length} same, ${diffs.length} different, ${unexplained} not explained by configuration or build`)
  process.exit(unexplained ? 1 : 0)
}

main().catch((e) => {
  console.error(`parity check failed: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(2)
})
