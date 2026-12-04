// Admin-panel trial T2: probes the throwaway test Jellyfin for transport and API facts (CORS, WebSocket, SDK paths, body shapes, config round trips) and prints a sanitized report.
//
// Usage: node tools/admin-probe/probe.mjs [--instance admin]   (or TESTSRV_INSTANCE=admin: the second server, port 8098)
// Safety: refuses any server but the selected throwaway one (loopback, port 8097 or 8098). Credentials come from the same
// .env.local keys that tools/testserver/setup.mjs uses and are never printed (all output is scrubbed).
// Every write is reverted in the same run; created objects are named wholphin-e2e-*.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectInstance } from '../testserver/instances.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SDK = path.join(REPO, 'node_modules', '@jellyfin', 'sdk', 'lib');

// ------------------------------------------------------------------ env, guard, output scrubbing
function readEnv() {
  const out = {};
  const f = path.join(REPO, '.env.local');
  if (!existsSync(f)) return out;
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const env = readEnv();
const { instance: INSTANCE } = selectInstance();
const BASE = (env[INSTANCE.envUrl] || INSTANCE.url).replace(/\/+$/, '');
const API_KEY = env[INSTANCE.envApiKey];
let parsed;
try { parsed = new URL(BASE); } catch { console.error('The throwaway server address is not configured.'); process.exit(2); }
if (parsed.port !== String(INSTANCE.port) || !['8097', '8098'].includes(parsed.port) || !['localhost', '127.0.0.1'].includes(parsed.hostname)) {
  console.error(`Refusing to run: this probe talks only to the throwaway test server (port ${INSTANCE.port}).`);
  process.exit(2);
}
const secrets = new Set();
const scrub = (s) => {
  let t = String(s);
  for (const x of secrets) if (x) t = t.split(x).join('<secret>');
  t = t.split(BASE).join('<throwaway server>').split(parsed.host).join('<throwaway server>');
  return t;
};
const out = (...a) => console.log(scrub(a.join(' ')));
const h = (t) => out(`\n## ${t}`);
const ledger = []; // every write: what, reverted?
secrets.add(env.TESTSRV_ADMIN_PASSWORD); secrets.add(env.TESTSRV_PASSWORD); secrets.add(API_KEY);
secrets.add(env.TESTSRV_ADMIN_USER);

const DEVICE = 'wholphin-e2e-probe';
const AUTH = `MediaBrowser Client="${DEVICE}", Device="${DEVICE}", DeviceId="${DEVICE}", Version="0.0.0"`;
let TOKEN = '';

async function req(method, p, { token = TOKEN, headers = {}, json, text, bytes, cancelBody = false } = {}) {
  const hd = { Authorization: token ? `${AUTH}, Token="${token}"` : AUTH, ...headers };
  let body;
  if (json !== undefined) { hd['Content-Type'] = hd['Content-Type'] || 'application/json'; body = JSON.stringify(json); }
  else if (text !== undefined) body = text;
  else if (bytes !== undefined) body = bytes;
  const r = await fetch(BASE + p, { method, headers: hd, body });
  let data = null;
  if (cancelBody) { await r.body?.cancel(); return { status: r.status, headers: r.headers, data: null }; }
  const ct = r.headers.get('content-type') || '';
  const raw = await r.arrayBuffer();
  if (ct.includes('json') && raw.byteLength) { try { data = JSON.parse(Buffer.from(raw).toString('utf8')); } catch { /* keep null */ } }
  else if (ct.startsWith('text/')) data = Buffer.from(raw).toString('utf8');
  return { status: r.status, headers: r.headers, data, size: raw.byteLength };
}

// flat "path: type" listing of a value (types only, never values)
function typeOf(v) { return v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v; }
function flat(v, prefix = '', acc = new Map(), depth = 0) {
  const t = typeOf(v);
  if (t === 'array') {
    acc.set(prefix || '(root)', 'array');
    if (v.length && depth < 4) for (const e of v.slice(0, 3)) flat(e, prefix + '[]', acc, depth + 1);
  } else if (t === 'object') {
    if (prefix) acc.set(prefix, 'object');
    if (depth < 4) for (const [k, x] of Object.entries(v)) flat(x, prefix ? `${prefix}.${k}` : k, acc, depth + 1);
  } else {
    const prev = acc.get(prefix);
    acc.set(prefix, prev && prev !== t && !prev.split('|').includes(t) ? `${prev}|${t}` : t);
  }
  return acc;
}
function showShape(v, limit = 90) {
  const m = flat(v);
  let i = 0;
  for (const [k, t] of m) { if (i++ >= limit) { out(`  ... (${m.size - limit} more)`); break; } out(`  ${k}: ${t}`); }
}
async function section(title, fn) {
  h(title);
  try { await fn(); } catch (e) { out(`  PROBE ERROR: ${e && e.message ? e.message : e}`); }
}

// ------------------------------------------------------------------ SDK parsing (installed @jellyfin/sdk)
const pascal = (f) => f.replace(/-api$/, '').split('-').map((s) => s[0].toUpperCase() + s.slice(1)).join('') + 'Api';
function parseSdk() {
  const dir = path.join(SDK, 'generated-client', 'api');
  const ops = []; // {cls, method, verb, path, ct, query[]}
  for (const f of readdirSync(dir).filter((x) => x.endsWith('-api.js'))) {
    const cls = pascal(f.replace(/\.js$/, ''));
    const src = readFileSync(path.join(dir, f), 'utf8');
    const re = /^ {8}(\w+): async \(([^)]*)\) => \{([\s\S]*?)(?=^ {8}\w+: async |\n    \};\n)/gm;
    let m;
    while ((m = re.exec(src))) {
      const body = m[3];
      const pm = body.match(/localVarPath = `([^`]+)`/); const vm = body.match(/method: '(\w+)'/);
      if (!pm || !vm) continue;
      const ct = body.match(/\['Content-Type'\] = '([^']+)'/);
      const query = [...body.matchAll(/localVarQueryParameter\['(\w+)'\]/g)].map((x) => x[1]);
      ops.push({ cls, method: m[1], verb: vm[1], path: pm[1].replace(/\$\{[^}]+\}/g, '{}'), ct: ct ? ct[1] : null, query, params: m[2] });
    }
  }
  return ops;
}
const sdkOps = parseSdk();
const opKey = (verb, p) => `${verb} ${p.replace(/\{[^}]*\}/g, '{}')}`;
const sdkByKey = new Map(sdkOps.map((o) => [opKey(o.verb, o.path), o]));
const sdkOp = (cls, method) => sdkOps.find((o) => o.cls === cls && o.method === method);
function modelFields(file) {
  const f = path.join(SDK, 'generated-client', 'models', file + '.d.ts');
  if (!existsSync(f)) return null;
  return [...readFileSync(f, 'utf8').matchAll(/^\s+'(\w+)'\??: ([^;]+);/gm)].map((x) => `${x[1]}: ${x[2].trim()}`);
}

// ------------------------------------------------------------------ main
async function login() {
  const r = await fetch(BASE + '/Users/AuthenticateByName', {
    method: 'POST', headers: { Authorization: AUTH, 'Content-Type': 'application/json' },
    body: JSON.stringify({ Username: env.TESTSRV_ADMIN_USER, Pw: env.TESTSRV_ADMIN_PASSWORD }),
  });
  if (!r.ok) throw new Error('admin sign-in failed with status ' + r.status);
  const j = await r.json();
  TOKEN = j.AccessToken; secrets.add(TOKEN);
  return j.User.Id;
}

const PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const DEV_ORIGIN = 'http://localhost:5173';
const OTHER_ORIGIN = 'https://example.org';

out('# T2 probe run against the throwaway test server');
const adminId = await login(); secrets.add(adminId);
const info0 = await req('GET', '/System/Info');
out(`Server version: ${info0.data?.Version}`);
const pendingBefore = info0.data?.HasPendingRestart;

// 1. CORS ---------------------------------------------------------------
await section('1. CORS', async () => {
  const targets = [['POST', '/Branding/Splashscreen'], ['DELETE', '/Devices'], ['PUT', '/Items/00000000000000000000000000000000'], ['POST', '/System/Configuration']];
  const norm = (v, origin) => (v === null ? '(absent)' : v === origin ? '<echo of request origin>' : v);
  for (const origin of [DEV_ORIGIN, OTHER_ORIGIN]) {
    const label = origin === DEV_ORIGIN ? 'app dev origin' : 'different origin';
    for (const [method, p] of targets) {
      const r = await fetch(BASE + p, {
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': 'authorization,content-type' },
      });
      const g = (k) => norm(r.headers.get(k), origin);
      out(`  [${label}] preflight ${method} ${p.replace(/[0-9a-f]{32}/, '<id>')}: status ${r.status}; allow-origin ${g('access-control-allow-origin')}; allow-methods ${g('access-control-allow-methods')}; allow-headers ${g('access-control-allow-headers')}; max-age ${g('access-control-max-age')}; allow-credentials ${g('access-control-allow-credentials')}`);
    }
    const r = await fetch(BASE + '/System/Info', { headers: { Origin: origin, Authorization: `${AUTH}, Token="${TOKEN}"` } });
    out(`  [${label}] real GET with Origin and Authorization: status ${r.status}; allow-origin ${norm(r.headers.get('access-control-allow-origin'), origin)}; expose-headers ${r.headers.get('access-control-expose-headers') ?? '(absent)'}`);
  }
});

// 2. WebSocket ----------------------------------------------------------
function wsProbe(label, query, { trigger } = {}) {
  return new Promise((resolve) => {
    const seen = new Map(); const events = []; const t0 = Date.now();
    let opened = false;
    const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/socket?${query}&deviceId=${DEVICE}-ws`);
    const finish = () => {
      try { ws.close(); } catch { /* ignore */ }
      resolve({ label, opened, events, seen });
    };
    const timer = setTimeout(finish, 8000);
    ws.addEventListener('open', async () => {
      opened = true;
      for (const t of ['SessionsStart', 'ScheduledTasksInfoStart', 'ActivityLogEntryStart']) {
        ws.send(JSON.stringify({ MessageType: t, Data: '0,1000' })); // "initial delay ms,interval ms"
      }
      if (trigger) setTimeout(() => trigger().catch((e) => out('  trigger error: ' + e.message)), 2000);
    });
    ws.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      const e = seen.get(m.MessageType) || { count: 0, shape: null, firstAt: Date.now() - t0 };
      (e.kinds ||= new Set()).add(Array.isArray(m.Data) ? `array(${m.Data.length})` : typeof m.Data);
      e.count++; if (!e.shape || (Array.isArray(m.Data) && m.Data.length && !e.nonEmpty)) { e.shape = m.Data === undefined ? null : flat(m.Data); e.nonEmpty = Array.isArray(m.Data) && m.Data.length > 0; }
      seen.set(m.MessageType, e);
      if (m.MessageType === 'ForceKeepAlive') ws.send(JSON.stringify({ MessageType: 'KeepAlive' }));
    });
    ws.addEventListener('error', () => events.push('error event'));
    ws.addEventListener('close', (ev) => { events.push(`closed code ${ev.code}`); clearTimeout(timer); resolve({ label, opened, events, seen }); });
  });
}
const PROBE_START = new Date().toISOString();
let sessionsLive = null;
await section('2. WebSocket /socket', async () => {
  // trigger: a real sign-in by the plain test user (new session and activity), a failed sign-in for a user that
  // does not exist, and one wrong password for the plain test user
  const AUTH2 = AUTH.replace(/wholphin-e2e-probe/g, 'wholphin-e2e-probe2');
  const post = (a, u, pw) => fetch(BASE + '/Users/AuthenticateByName', { method: 'POST', headers: { Authorization: a, 'Content-Type': 'application/json' }, body: JSON.stringify({ Username: u, Pw: pw }) });
  const trigger = async () => {
    await post(AUTH2, env.TESTSRV_USER, env.TESTSRV_PASSWORD);
    await post(AUTH2, 'wholphin-e2e-nouser', 'x');
    await post(AUTH2, env.TESTSRV_USER, 'definitely-wrong-' + Date.now());
    const s = await req('GET', '/Sessions'); sessionsLive = s.data;
  };
  secrets.add(env.TESTSRV_USER);
  const results = [];
  results.push(await wsProbe('ApiKey= (session token)', `ApiKey=${TOKEN}`, { trigger }));
  const loginOnly = async () => { await post(AUTH2, env.TESTSRV_USER, env.TESTSRV_PASSWORD); };
  results.push(await wsProbe('api_key= (legacy name, session token)', `api_key=${TOKEN}`, { trigger: loginOnly }));
  if (API_KEY) results.push(await wsProbe('ApiKey= (server API key)', `ApiKey=${API_KEY}`, { trigger: loginOnly }));
  results.push(await wsProbe('negative control: wrong token', 'ApiKey=00000000000000000000000000000000'));
  for (const r of results) {
    out(`  ${r.label}: ${r.opened ? 'OPENED' : 'did not open'}; ${r.events.join(', ') || 'no close within 8 s'}`);
    for (const [t, e] of r.seen) {
      out(`    message ${t}: ${e.count} in 8 s, first after ${e.firstAt} ms; Data kinds: ${[...e.kinds].join(', ')}`);
      if (e.shape) { let i = 0; for (const [k, ty] of e.shape) { if (i++ > 14) { out('      ...'); break; } out(`      Data.${k}: ${ty}`); } }
    }
  }
});

// 3. SDK -----------------------------------------------------------------
await section('3. SDK 1.0.2 import paths and method names', async () => {
  const pkg = JSON.parse(readFileSync(path.join(REPO, 'node_modules/@jellyfin/sdk/package.json'), 'utf8'));
  out(`  installed version ${pkg.version}; package.json has an exports map: ${pkg.exports ? 'yes' : 'no (deep paths resolve as files)'}`);
  const classes = [
    ['System', 'system-api', 'SystemApi'], ['Configuration (named and server)', 'system-api', 'SystemApi'], ['Branding', 'branding-api', 'BrandingApi'],
    ['User', 'user-api', 'UserApi'], ['Devices', 'device-api', 'DeviceApi'], ['ApiKey (Auth/Keys)', 'authentication-api', 'AuthenticationApi'],
    ['ActivityLog', 'system-api', 'SystemApi'], ['ScheduledTasks', 'scheduled-task-api', 'ScheduledTaskApi'], ['Plugins', 'plugin-api', 'PluginApi'],
    ['Package', 'plugin-api', 'PluginApi'], ['LibraryStructure', 'library-structure-api', 'LibraryStructureApi'], ['Library', 'library-api', 'LibraryApi'],
    ['Environment', 'environment-api', 'EnvironmentApi'], ['Session', 'session-api', 'SessionApi'], ['Backup', 'backup-api', 'BackupApi'],
    ['LiveTv', 'live-tv-api', 'LiveTvApi'], ['Trickplay', 'trick-play-api', 'TrickPlayApi'], ['MediaSegments', 'media-segment-api', 'MediaSegmentApi'],
    ['Localization', 'localization-api', 'LocalizationApi'], ['DisplayPreferences', 'display-preference-api', 'DisplayPreferenceApi'],
    ['Image (splash, user image)', 'image-api', 'ImageApi'], ['Startup', 'startup-api', 'StartupApi'],
  ];
  for (const [label, file, cls] of classes) {
    const p = path.join(SDK, 'utils', 'api', file + '.js');
    let status = 'MISSING';
    let getter = '';
    if (existsSync(p)) {
      const m = await import('file://' + p.replace(/\\/g, '/'));
      getter = Object.keys(m).find((k) => /^get\w+Api$/.test(k)) || '';
      status = getter && typeof m[getter] === 'function' ? 'imports, getter is a function' : 'file exists, no getter';
    }
    const n = sdkOps.filter((o) => o.cls === cls).length;
    out(`  ${label}: import '@jellyfin/sdk/lib/utils/api/${file}' -> ${getter || '(none)'} (${status}); class ${cls}, ${n} operations`);
  }
  const clientLog = sdkOps.filter((o) => o.path.startsWith('/ClientLog'));
  out('  ClientLog operations: ' + clientLog.map((o) => `${o.verb} ${o.path} -> ${o.cls}.${o.method}`).join('; '));
  out(`  ClientLog: ${clientLog.length ? clientLog.map((o) => `${o.cls}.${o.method}`).join(', ') : 'NO operation for /ClientLog/Document in the installed SDK (and no ClientLogApi class)'}`);
  const keys = sdkOps.filter((o) => o.path.startsWith('/Auth/Keys'));
  out(`  ApiKey operations: ${keys.map((o) => `${o.verb} ${o.path} -> ${o.cls}.${o.method}`).join('; ')}`);

  // compare to the inventory
  const inv = readFileSync(path.join(REPO, 'docs/spec/admin/api-inventory.md'), 'utf8');
  const rows = new Map();
  for (const m of inv.matchAll(/^\| `(GET|POST|PUT|DELETE|HEAD|PATCH) (\S+)` \| `?([\w.]+|\(none\))`?\s*\|/gm)) rows.set(opKey(m[1], m[2]), m[3]);
  let same = 0; const diffs = [];
  for (const [k, claimed] of rows) {
    const o = sdkByKey.get(k);
    const actual = o ? `${o.cls}.${o.method}` : '(none)';
    if (actual === claimed) same++; else diffs.push(`${k.replace(/\{\}/g, '{}')}: inventory says ${claimed}, installed SDK has ${actual}`);
  }
  out(`  Inventory rows compared: ${rows.size}; identical: ${same}; different: ${diffs.length}`);
  for (const d of diffs) out(`    MISMATCH ${d}`);
  // operations the plan certainly uses, with installed names
  const want = ['GET /System/Info', 'GET /System/Info/Storage', 'GET /System/Configuration', 'POST /System/Configuration', 'GET /System/Configuration/{}', 'POST /System/Configuration/{}',
    'POST /System/Restart', 'POST /System/Shutdown', 'GET /System/Logs', 'GET /System/Logs/Log', 'GET /System/ActivityLog/Entries', 'GET /Branding/Configuration',
    'GET /Branding/Splashscreen', 'POST /Branding/Splashscreen', 'DELETE /Branding/Splashscreen', 'GET /Auth/Keys', 'POST /Auth/Keys', 'DELETE /Auth/Keys/{}',
    'GET /ScheduledTasks', 'POST /ScheduledTasks/Running/{}', 'DELETE /ScheduledTasks/Running/{}', 'POST /ScheduledTasks/{}/Triggers', 'GET /Plugins', 'GET /Plugins/{}/Configuration',
    'POST /Plugins/{}/Configuration', 'POST /UserImage', 'DELETE /UserImage', 'GET /Environment/DirectoryContents', 'GET /Environment/Drives', 'GET /Environment/ParentPath',
    'GET /Environment/DefaultDirectoryBrowser', 'POST /Environment/ValidatePath', 'GET /Environment/NetworkShares', 'GET /Sessions', 'GET /Backup', 'POST /Backup/Create', 'POST /Backup/Restore',
    'GET /Localization/Cultures', 'GET /Localization/Options', 'GET /Localization/ParentalRatings', 'GET /Localization/Countries', 'GET /DisplayPreferences/{}', 'POST /DisplayPreferences/{}',
    'POST /Library/Refresh', 'GET /Devices', 'DELETE /Devices', 'POST /Devices/Options'];
  out('  Installed operation names for the paths the plan needs:');
  for (const k of want) { const o = sdkByKey.get(k); out(`    ${k} -> ${o ? `${o.cls}.${o.method}${o.ct ? ` (Content-Type ${o.ct})` : ''}` : 'NOT IN INSTALLED SDK'}`); }
  const un = sdkOps.filter((o) => /Image|UserImage/.test(o.method) && /User/.test(o.method)).map((o) => `${o.verb} ${o.path} -> ${o.cls}.${o.method}`);
  out('  User image operations in SDK: ' + un.join('; '));
});

// 4/5. Body shapes and live facts ---------------------------------------
await section('4a. updatePluginConfiguration body shape', async () => {
  const o = sdkOp('PluginApi', 'updatePluginConfiguration');
  out(`  SDK: ${o ? `${o.verb} ${o.path}, Content-Type ${o.ct}, params (${o.params})` : 'no such method'}`);
  const pl = await req('GET', '/Plugins');
  out(`  GET /Plugins: status ${pl.status}; ${Array.isArray(pl.data) ? pl.data.length : '?'} plugins; item shape:`);
  if (pl.data?.[0]) showShape(pl.data[0]);
  for (const [i, p] of (pl.data || []).entries()) {
    const g = await req('GET', `/Plugins/${p.Id}/Configuration`);
    out(`  plugin #${i + 1} (${p.Status}, CanUninstall ${p.CanUninstall}, HasImage ${p.HasImage}): GET configuration -> status ${g.status}; content-type ${g.headers.get('content-type')}; shape:`);
    if (g.status !== 200 || !g.data || typeof g.data !== 'object') continue;
    showShape(g.data, 25);
    if (i !== 0 && (pl.data.length > 1)) continue; // round-trip only the first plugin with a readable configuration
    const original = JSON.parse(JSON.stringify(g.data));
    const probe = { ...original, WholphinProbeUnknown: 'x' };
    const w = await req('POST', `/Plugins/${p.Id}/Configuration`, { json: probe });
    const back = await req('GET', `/Plugins/${p.Id}/Configuration`);
    out(`  round trip with an unknown extra field: POST status ${w.status} (body is the configuration object as JSON); field survived: ${back.data && 'WholphinProbeUnknown' in back.data}`);
    const r = await req('POST', `/Plugins/${p.Id}/Configuration`, { json: original });
    const after = await req('GET', `/Plugins/${p.Id}/Configuration`);
    const same = JSON.stringify(after.data) === JSON.stringify(original);
    ledger.push({ what: 'plugin configuration of the first plugin (unknown field added, then original posted)', reverted: r.status < 300 && same });
    out(`  restored: POST status ${r.status}; configuration equals original: ${same}`);
    break;
  }
});

await section('4b. Splash screen upload, GET existence', async () => {
  const up = sdkOp('ImageApi', 'uploadCustomSplashscreen');
  out(`  SDK: ${up ? `${up.verb} ${up.path}, Content-Type ${up.ct}` : 'no such method'}; getter for the image: ${sdkOps.filter((o) => o.path === '/Branding/Splashscreen').map((o) => `${o.verb} -> ${o.method} query(${o.query.join(',')})`).join('; ')}`);
  const g0 = await req('GET', '/Branding/Splashscreen', { token: '' });
  out(`  GET /Branding/Splashscreen without any sign-in, nothing uploaded: status ${g0.status}; content-type ${g0.headers.get('content-type')}`);
  const bc = await req('GET', '/Branding/Configuration', { token: '' });
  out(`  GET /Branding/Configuration (anonymous): status ${bc.status}; shape:`); showShape(bc.data);
  out(`  404 body keys: ${g0.data && typeof g0.data === 'object' ? Object.keys(g0.data).join(', ') : typeOf(g0.data)}`);
  for (const m of ['uploadCustomSplashscreen']) { const o = sdkOp('ImageApi', m); out(`  SDK ${m} parameters: (${o?.params}) - the body is typed as File and serialised by axios as-is`); }
  if (g0.status === 200) { out('  A splash image is already set on this server: upload not probed (would overwrite it).'); return; }
  // does the read answer once the splash screen is enabled (branding setting) and nothing is uploaded?
  const b0 = await req('GET', '/System/Configuration/branding');
  const bOrig = JSON.parse(JSON.stringify(b0.data));
  await req('POST', '/System/Configuration/branding', { json: { ...bOrig, SplashscreenEnabled: true } });
  const gE = await req('GET', '/Branding/Splashscreen', { token: '' });
  out(`  with SplashscreenEnabled=true and no upload: GET status ${gE.status}; content-type ${gE.headers.get('content-type')}; ${gE.size} bytes`);
  const w0 = await req('POST', '/Branding/Splashscreen', { text: PNG_B64, headers: { 'Content-Type': 'image/png' } });
  const gU = await req('GET', '/Branding/Splashscreen', { token: '' });
  out(`  with SplashscreenEnabled=true and an upload (POST status ${w0.status}): GET status ${gU.status}; content-type ${gU.headers.get('content-type')}; ${gU.size} bytes`);
  const gU2 = await req('GET', '/Branding/Splashscreen?format=Png&tag=x', { token: '' });
  out(`  same with format=Png&tag=x: status ${gU2.status}; ${gU2.size} bytes`);
  const bc2 = await req('GET', '/Branding/Configuration', { token: '' });
  out(`  anonymous /Branding/Configuration now: fields ${Object.keys(bc2.data).join(', ')}`);
  await req('DELETE', '/Branding/Splashscreen');
  const gD = await req('GET', '/Branding/Splashscreen', { token: '' });
  out(`  after DELETE (still enabled): GET status ${gD.status}`);
  await req('POST', '/System/Configuration/branding', { json: bOrig });
  const b1 = await req('GET', '/System/Configuration/branding');
  ledger.push({ what: 'branding configuration SplashscreenEnabled toggled and restored', reverted: JSON.stringify(b1.data) === JSON.stringify(bOrig) });
  out(`  branding configuration restored: ${JSON.stringify(b1.data) === JSON.stringify(bOrig)}`);
  // base64 body
  const w = await req('POST', '/Branding/Splashscreen', { text: PNG_B64, headers: { 'Content-Type': 'image/png' } });
  out(`  POST base64 text body with Content-Type image/png: status ${w.status}`);
  const g1 = await req('GET', '/Branding/Splashscreen', { token: '' });
  out(`  GET afterwards: status ${g1.status}; content-type ${g1.headers.get('content-type')}; ${g1.size} bytes`);
  const d = await req('DELETE', '/Branding/Splashscreen');
  const g2 = await req('GET', '/Branding/Splashscreen', { token: '' });
  out(`  DELETE: status ${d.status}; GET afterwards: status ${g2.status}`);
  let reverted = d.status < 300 && g2.status !== 200;
  if (w.status >= 300) { // maybe raw bytes are what it wants
    const w2 = await req('POST', '/Branding/Splashscreen', { bytes: Buffer.from(PNG_B64, 'base64'), headers: { 'Content-Type': 'image/png' } });
    out(`  POST raw PNG bytes: status ${w2.status}`);
    const d2 = await req('DELETE', '/Branding/Splashscreen'); const g3 = await req('GET', '/Branding/Splashscreen', { token: '' });
    reverted = reverted && g3.status !== 200; out(`  cleanup DELETE ${d2.status}, GET ${g3.status}`);
  }
  ledger.push({ what: 'splash screen uploaded and deleted', reverted });
});

await section('4c. User image upload and delete (wholphin-e2e user)', async () => {
  for (const m of ['postUserImage', 'deleteUserImage']) { const o = sdkOp('ImageApi', m); out(`  SDK ${m}: ${o ? `${o.verb} ${o.path}, Content-Type ${o.ct}, query(${o.query.join(',')})` : 'not in installed SDK'}`); }
  const legacy = sdkOps.filter((o) => /^\/Users\/\{\}\/Images/.test(o.path)).map((o) => `${o.verb} ${o.path} -> ${o.method}`);
  out(`  legacy path operations: ${legacy.join('; ') || 'none'}`);
  const pw = 'Pr0be-' + Math.random().toString(36).slice(2) + 'Zz'; secrets.add(pw);
  const c = await req('POST', '/Users/New', { json: { Name: 'wholphin-e2e-probe-user', Password: pw } });
  out(`  create test user: status ${c.status}`);
  if (c.status >= 300) return;
  const uid = c.data.Id; secrets.add(uid);
  try {
    const up = await req('POST', `/UserImage?userId=${uid}`, { text: PNG_B64, headers: { 'Content-Type': 'image/png' } });
    const u1 = await req('GET', `/Users/${uid}`);
    out(`  POST /UserImage?userId= (base64 text, image/png): status ${up.status}; PrimaryImageTag present afterwards: ${!!u1.data?.PrimaryImageTag}`);
    const del = await req('DELETE', `/UserImage?userId=${uid}`);
    const u2 = await req('GET', `/Users/${uid}`);
    out(`  DELETE /UserImage?userId=: status ${del.status}; PrimaryImageTag present afterwards: ${!!u2.data?.PrimaryImageTag}`);
    const raw = await req('POST', `/UserImage?userId=${uid}`, { bytes: Buffer.from(PNG_B64, 'base64'), headers: { 'Content-Type': 'image/png' } });
    out(`  POST /UserImage with raw PNG bytes instead: status ${raw.status}`);
    await req('DELETE', `/UserImage?userId=${uid}`);
    const leg = await req('POST', `/Users/${uid}/Images/Primary`, { text: PNG_B64, headers: { 'Content-Type': 'image/png' } });
    out(`  legacy POST /Users/{id}/Images/Primary (base64): status ${leg.status}`);
    await req('DELETE', `/Users/${uid}/Images/Primary`);
  } finally {
    const d = await req('DELETE', `/Users/${uid}`);
    const chk = await req('GET', `/Users/${uid}`);
    ledger.push({ what: 'test user wholphin-e2e-probe-user created with images, deleted', reverted: d.status < 300 && chk.status === 404 });
    out(`  deleted test user: status ${d.status}; GET afterwards ${chk.status}`);
  }
});

await section('4d. Environment (folder picker)', async () => {
  for (const p of ['/Environment/DirectoryContents', '/Environment/Drives', '/Environment/ParentPath', '/Environment/DefaultDirectoryBrowser', '/Environment/ValidatePath', '/Environment/NetworkShares']) {
    out(`  SDK: ${sdkOps.filter((o) => o.path === p).map((o) => `${o.verb} ${p} -> ${o.cls}.${o.method}(query: ${o.query.join(',') || '-'}; Content-Type ${o.ct || '-'})`).join('; ') || p + ' not in SDK'}`);
  }
  const dc = await req('GET', '/Environment/DirectoryContents?path=%2F&includeFiles=false&includeDirectories=true');
  out(`  GET DirectoryContents path=/ dirs only: status ${dc.status}; ${Array.isArray(dc.data) ? dc.data.length + ' entries' : ''}; entry shape:`);
  if (dc.data?.[0]) showShape(dc.data[0]);
  out(`  distinct Type values: ${[...new Set((dc.data || []).map((e) => e.Type))].join(', ')}`);
  const dc2 = await req('GET', '/Environment/DirectoryContents?path=%2F&includeFiles=true&includeDirectories=true');
  out(`  with includeFiles=true: ${Array.isArray(dc2.data) ? dc2.data.length : '?'} entries; Types: ${[...new Set((dc2.data || []).map((e) => e.Type))].join(', ')}`);
  const nope = await req('GET', '/Environment/DirectoryContents?path=%2Fdoes-not-exist-wholphin');
  out(`  nonexistent path: status ${nope.status}`);
  const dr = await req('GET', '/Environment/Drives'); out(`  GET Drives: status ${dr.status}; ${Array.isArray(dr.data) ? dr.data.length : '?'} entries; shape:`); if (dr.data?.[0]) showShape(dr.data[0]);
  const pp = await req('GET', '/Environment/ParentPath?path=%2Fusr%2Fshare'); out(`  GET ParentPath path=/usr/share: status ${pp.status}; value is a ${typeOf(pp.data)}; content-type ${pp.headers.get('content-type')}`);
  const dd = await req('GET', '/Environment/DefaultDirectoryBrowser'); out(`  GET DefaultDirectoryBrowser: status ${dd.status}; shape:`); showShape(dd.data ?? {});
  const vp = await req('POST', '/Environment/ValidatePath', { json: { Path: '/', ValidateWriteable: false, IsFile: false } }); out(`  POST ValidatePath: status ${vp.status}`);
  const vp2 = await req('POST', '/Environment/ValidatePath', { json: { Path: '/does-not-exist-wholphin', ValidateWriteable: false, IsFile: false } }); out(`  POST ValidatePath for a missing path: status ${vp2.status}`);
  const ns = await req('GET', '/Environment/NetworkShares'); out(`  GET NetworkShares: status ${ns.status}; ${Array.isArray(ns.data) ? ns.data.length + ' entries' : 'body ' + typeOf(ns.data)}`);
});

await section('5a. Slow-response fields and unknown-field round trip', async () => {
  const c = await req('GET', '/System/Configuration');
  const slow = Object.entries(c.data).filter(([k]) => /slow/i.test(k));
  out(`  ServerConfiguration fields matching /slow/i: ${slow.map(([k, v]) => `${k}: ${typeOf(v)} (default-ish value ${JSON.stringify(v)})`).join('; ') || 'none'}`);
  out(`  total top-level fields: ${Object.keys(c.data).length}`);
  const original = JSON.parse(JSON.stringify(c.data));
  const probe = { ...original, WholphinProbeUnknown: 'x' };
  const w = await req('POST', '/System/Configuration', { json: probe });
  const back = await req('GET', '/System/Configuration');
  out(`  POST with an unknown extra field: status ${w.status}; unknown field present on the next GET: ${'WholphinProbeUnknown' in back.data}; every known field unchanged: ${JSON.stringify(Object.fromEntries(Object.entries(back.data))) === JSON.stringify(original)}`);
  const r = await req('POST', '/System/Configuration', { json: original });
  const after = await req('GET', '/System/Configuration');
  const same = JSON.stringify(after.data) === JSON.stringify(original);
  ledger.push({ what: 'POST /System/Configuration (unknown field added, then original posted)', reverted: r.status < 300 && same });
  out(`  restore: status ${r.status}; configuration equals the original snapshot: ${same}`);
  // a named section
  const n0 = await req('GET', '/System/Configuration/xbmcmetadata');
  if (n0.status === 200) {
    const o2 = JSON.parse(JSON.stringify(n0.data));
    const w2 = await req('POST', '/System/Configuration/xbmcmetadata', { json: { ...o2, WholphinProbeUnknown: 'x' } });
    const b2 = await req('GET', '/System/Configuration/xbmcmetadata');
    out(`  named section xbmcmetadata: POST with unknown field status ${w2.status}; field survived: ${'WholphinProbeUnknown' in b2.data}`);
    const r2 = await req('POST', '/System/Configuration/xbmcmetadata', { json: o2 });
    const a2 = await req('GET', '/System/Configuration/xbmcmetadata');
    ledger.push({ what: 'POST /System/Configuration/xbmcmetadata (unknown field, then original)', reverted: r2.status < 300 && JSON.stringify(a2.data) === JSON.stringify(o2) });
    out(`  restore of the named section: status ${r2.status}; equals original: ${JSON.stringify(a2.data) === JSON.stringify(o2)}`);
  }
  const bc = await req('GET', '/System/Configuration/branding');
  out(`  GET /System/Configuration/branding: status ${bc.status}; fields: ${bc.data ? Object.keys(bc.data).join(', ') : ''}`);
  const sinfo = await req('GET', '/System/Info');
  out(`  HasPendingRestart before the probe: ${pendingBefore}; now: ${sinfo.data.HasPendingRestart}`);
});

await section('5b. Activity log: order, paging, failed-login Type', async () => {
  const p1 = await req('GET', '/System/ActivityLog/Entries?startIndex=0&limit=6');
  out(`  status ${p1.status}; envelope fields: ${Object.keys(p1.data).join(', ')}; TotalRecordCount ${typeOf(p1.data.TotalRecordCount)}`);
  const items = p1.data.Items;
  const ds = items.map((e) => Date.parse(e.Date));
  const desc = ds.every((d, i) => i === 0 || d <= ds[i - 1]); const asc = ds.every((d, i) => i === 0 || d >= ds[i - 1]);
  out(`  default order of Items by Date: ${desc ? 'newest first (descending)' : asc ? 'oldest first (ascending)' : 'mixed'}`);
  const ids = (x) => x.map((e) => e.Id);
  const a = await req('GET', '/System/ActivityLog/Entries?startIndex=0&limit=3');
  const b = await req('GET', '/System/ActivityLog/Entries?startIndex=3&limit=3');
  out(`  paging: startIndex=0,limit=3 returned ${a.data.Items.length}; startIndex=3,limit=3 returned ${b.data.Items.length}; together equal the first six: ${JSON.stringify([...ids(a.data.Items), ...ids(b.data.Items)]) === JSON.stringify(ids(items))}; StartIndex echoed: ${b.data.StartIndex}`);
  const s = await req('GET', '/System/ActivityLog/Entries?startIndex=0&limit=6&sortOrder=Ascending&sortBy=Date');
  out(`  unknown sortBy/sortOrder parameters: status ${s.status}; same order as without them: ${JSON.stringify(ids(s.data.Items)) === JSON.stringify(ids(items))} (so the server has no sort parameters)`);
  const all = await req('GET', '/System/ActivityLog/Entries?startIndex=0&limit=300');
  const types = new Map(); for (const e of all.data.Items) { const k = `${e.Type} / ${e.Severity}`; types.set(k, (types.get(k) || 0) + 1); }
  out(`  Type / Severity pairs among the newest ${all.data.Items.length} entries (of ${all.data.TotalRecordCount}): ${[...types].map(([k, n]) => `${k} x${n}`).join('; ')}`);
  out('  entry shape:'); showShape(items[0]);
  const tt = await req('GET', '/System/ActivityLog/Entries?limit=300&hasUserId=true'); const tf = await req('GET', '/System/ActivityLog/Entries?limit=300&hasUserId=false');
  out(`  hasUserId=true -> ${tt.data.TotalRecordCount} total; hasUserId=false -> ${tf.data.TotalRecordCount} total; unfiltered ${all.data.TotalRecordCount}`);
  const md = await req('GET', `/System/ActivityLog/Entries?limit=300&minDate=${encodeURIComponent(new Date(Date.now() + 86400000).toISOString())}`);
  out(`  minDate in the future: ${md.data.Items.length} items`);
  // entries created during this run (since PROBE_START): the socket probe signed in the plain test user, failed once for a user that does not exist and once with a wrong password
  const recent = await req('GET', `/System/ActivityLog/Entries?limit=100&minDate=${encodeURIComponent(PROBE_START)}`);
  const mask = (s) => String(s ?? '').replace(/\d+\.\d+\.\d+\.\d+/g, '<ip>').split(env.TESTSRV_USER).join('<plain test user>');
  out(`  entries created during this run (${recent.data.Items.length}), oldest first, Type / Severity / Name pattern / UserId present / Overview pattern:`);
  for (const e of recent.data.Items.slice().reverse().slice(0, 30)) out(`    ${e.Type} / ${e.Severity} / "${mask(e.Name)}" / UserId ${e.UserId && e.UserId !== '00000000000000000000000000000000' ? 'set' : 'empty-guid'} / Overview "${mask(e.ShortOverview ?? e.Overview ?? '')}"`);
  ledger.push({ what: 'activity log rows (sign-ins, two failed sign-ins, session start/end); the API has no delete for activity rows', reverted: false });
});

await section('5c. Log files and Range', async () => {
  const l = await req('GET', '/System/Logs');
  out(`  GET /System/Logs: status ${l.status}; ${Array.isArray(l.data) ? l.data.length : '?'} files; item shape:`); if (l.data?.[0]) showShape(l.data[0]);
  const f = (l.data || []).slice().sort((x, y) => x.Size - y.Size).find((x) => x.Size > 200) || (l.data || [])[0];
  if (!f) return;
  const p = `/System/Logs/Log?name=${encodeURIComponent(f.Name)}`;
  const plain = await req('GET', p, { cancelBody: true });
  out(`  no Range header: status ${plain.status}; content-type ${plain.headers.get('content-type')}; content-length ${plain.headers.get('content-length')}; accept-ranges ${plain.headers.get('accept-ranges') ?? '(absent)'}; transfer-encoding ${plain.headers.get('transfer-encoding') ?? '(absent)'}`);
  const rg = await fetch(BASE + p, { headers: { Authorization: `${AUTH}, Token="${TOKEN}"`, Range: 'bytes=0-99' } });
  const buf = await rg.arrayBuffer();
  out(`  Range: bytes=0-99: status ${rg.status}; body ${buf.byteLength} bytes; content-range ${rg.headers.get('content-range') ?? '(absent)'}; accept-ranges ${rg.headers.get('accept-ranges') ?? '(absent)'}`);
  const rg2 = await fetch(BASE + p, { headers: { Authorization: `${AUTH}, Token="${TOKEN}"`, Range: 'bytes=-50' } });
  const buf2 = await rg2.arrayBuffer();
  out(`  Range: bytes=-50 (tail): status ${rg2.status}; body ${buf2.byteLength} bytes; content-range ${rg2.headers.get('content-range') ?? '(absent)'}`);
  const hd = await req('HEAD', p);
  out(`  HEAD: status ${hd.status}; content-length ${hd.headers.get('content-length')}`);
  const noauth = await req('GET', p, { token: '', cancelBody: true });
  out(`  no token: status ${noauth.status}`);
  out(`  sizes: largest log file is ${Math.max(...l.data.map((x) => x.Size))} bytes (the plan's 20 MB limit is for real servers)`);
});

await section('6. Overview shapes', async () => {
  out('  GET /System/Info (field: type):'); showShape(info0.data);
  const pub = await req('GET', '/System/Info/Public', { token: '' }); out('  GET /System/Info/Public (anonymous):'); showShape(pub.data);
  out(`  "newer version" signal: fields matching /update|latest|newer/i in /System/Info: ${Object.keys(info0.data).filter((k) => /update|latest|newer/i.test(k)).join(', ') || 'none'}; pending-restart signal: ${Object.keys(info0.data).filter((k) => /restart/i.test(k)).join(', ')}`);
  const st = await req('GET', '/System/Info/Storage'); out(`  GET /System/Info/Storage: status ${st.status}; shape:`); if (st.data) showShape(st.data);
  if (st.data) {
    const fs0 = [...(st.data.Libraries || []).flatMap((x) => x.Folders || []), ...[st.data.ProgramDataFolder, st.data.WebFolder, st.data.ImageCacheFolder, st.data.CacheFolder, st.data.LogFolder, st.data.InternalMetadataFolder, st.data.TranscodingTempFolder].filter(Boolean)];
    out(`  ${fs0.length} folder entries; distinct DeviceId count: ${new Set(fs0.map((x) => x.DeviceId)).size}; StorageType values: ${[...new Set(fs0.map((x) => x.StorageType))].join(', ')}; one free/used example: FreeSpace ${typeOf(fs0[0]?.FreeSpace)}, UsedSpace ${typeOf(fs0[0]?.UsedSpace)} (bytes)`);
  }
  const se = await req('GET', '/Sessions'); out(`  GET /Sessions: status ${se.status}; ${se.data.length} sessions right now (idle).`);
  const live = sessionsLive && sessionsLive.length ? sessionsLive : se.data;
  out(`  GET /Sessions captured while the socket probe and a second sign-in were active (${live.length} sessions); item shape (observed):`); if (live[0]) showShape(live[0], 70);
  out(`  observed sessions with NowPlayingItem: ${se.data.filter((s) => s.NowPlayingItem).length}, with TranscodingInfo: ${se.data.filter((s) => s.TranscodingInfo).length} (none are playing on the throwaway server, so the nested shapes come from the SDK types below)`);
  for (const [model, label, only] of [['session-info-dto', 'SessionInfoDto (SDK type)', /^(PlayState|NowPlayingItem|TranscodingInfo|LastActivityDate|LastPlaybackCheckIn|Client|DeviceName|ApplicationVersion|UserName|IsActive|SupportsRemoteControl|PlayableMediaTypes|NowViewingItem|FullNowPlayingItem|UserId|Id|DeviceId|RemoteEndPoint)\b/], ['player-state-info', 'PlayerStateInfo (SDK type)', null], ['transcoding-info', 'TranscodingInfo (SDK type)', null], ['task-info', 'TaskInfo (SDK type)', null], ['task-result', 'TaskResult (SDK type)', null], ['activity-log-entry', 'ActivityLogEntry (SDK type)', null], ['system-storage-dto', 'SystemStorageDto (SDK type)', null], ['folder-storage-dto', 'FolderStorageDto (SDK type)', null], ['library-storage-dto', 'LibraryStorageDto (SDK type)', null]]) {
    const f = modelFields(model);
    out(`  ${label}: ${f ? f.filter((x) => !only || only.test(x)).join('; ') : 'not in the installed SDK'}`);
  }
  const trf = path.join(SDK, 'generated-client', 'models', 'transcode-reason.d.ts');
  out(`  TranscodeReason values (SDK): ${existsSync(trf) ? [...readFileSync(trf, 'utf8').matchAll(/readonly (\w+): "/g)].map((x) => x[1]).join(', ') : 'n/a'}`);
  const ts = await req('GET', '/ScheduledTasks'); out(`  GET /ScheduledTasks: status ${ts.status}; ${ts.data.length} tasks; item shape:`); showShape(ts.data.find((t) => t.LastExecutionResult) || ts.data[0], 70);
  out(`  distinct State values: ${[...new Set(ts.data.map((t) => t.State))].join(', ')}; LastExecutionResult.Status values: ${[...new Set(ts.data.map((t) => t.LastExecutionResult?.Status).filter(Boolean))].join(', ')}; Trigger Type values: ${[...new Set(ts.data.flatMap((t) => t.Triggers.map((x) => x.Type)))].join(', ')}; CurrentProgressPercentage is ${typeOf(ts.data[0].CurrentProgressPercentage)} when idle (null/absent while not running); IsHidden present: ${'IsHidden' in ts.data[0]}`);
  out(`  trigger tick fields: TimeOfDayTicks/IntervalTicks/MaxRuntimeTicks are ${typeOf(ts.data.flatMap((t) => t.Triggers).find((x) => x.IntervalTicks !== undefined)?.IntervalTicks)} in 100 ns ticks`);
  const bk = await req('GET', '/Backup'); out(`  GET /Backup: status ${bk.status}; ${Array.isArray(bk.data) ? bk.data.length + ' entries' : ''}; item shape:`); if (bk.data?.[0]) showShape(bk.data[0]); else out('  (no backups exist; shape from SDK: ' + (modelFields('backup-manifest-dto') || []).join('; ') + ')');
});

await section('7. Backup duration and size', async () => {
  out('  NOT PROBED: the throwaway server database is several MB and creating a backup cannot be undone through the API (there is no delete operation), so the run did not create one. SDK: ' + sdkOps.filter((o) => o.cls === 'BackupApi').map((o) => `${o.verb} ${o.path} -> ${o.method}`).join('; '));
  out('  BackupOptionsDto fields (SDK): ' + (modelFields('backup-options-dto') || []).join('; '));
  out('  BackupManifestDto fields (SDK): ' + (modelFields('backup-manifest-dto') || []).join('; '));
});

// cleanup: remove the probe device (revokes the probe's own session tokens)
await section('Cleanup', async () => {
  for (const id of [DEVICE + '-ws', DEVICE + '2', DEVICE]) {
    const d = await req('DELETE', `/Devices?id=${encodeURIComponent(id)}`);
    out(`  DELETE device ${id}: status ${d.status}`);
  }
  const chk = await fetch(BASE + '/System/Info', { headers: { Authorization: `${AUTH}, Token="${TOKEN}"` } });
  out(`  the probe's own token afterwards: status ${chk.status} (401 means the device was removed)`);
  ledger.push({ what: 'probe device records (sign-in session)', reverted: chk.status === 401 });
});

h('Write ledger');
for (const l of ledger) out(`  ${l.reverted ? 'REVERTED ' : 'NOT REVERTIBLE '} ${l.what}`);
