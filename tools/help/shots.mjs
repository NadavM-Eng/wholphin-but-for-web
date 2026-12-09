// Takes the Help guides' screenshots on a phone-sized page (headless, muted Edge) from the throwaway test server and records each step's tap spot in src/features/help/shots.gen.json.
//
//   node tools/heavy-lock.mjs run "help: guide screenshots" -- node tools/help/shots.mjs [--lang he,en] [--guide watch]
//
// Test server (TESTSRV_* in .env.local, port 8097) and the test account only; one sign-in per language run (its own
// device id), signed out at the end. Starts its own dev server on port 5611 and stops it. Scenes: tools/help/scenes.mjs.
// Each scene runs in a fresh phone page: signed in, or (session: 'signedOut') knowing the server with nobody signed in.
// Drawn scenes (scene.drawn) are the designer's drawings, for the screens no real shot can show (lead: real screens
// wherever the app can show them). The whole set is rebuilt by one run: node tools/help/shots.mjs, then export.mjs.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { jf, sessionStorageInit, signIn, TS } from '../perf/lib.mjs'
import { DRAWN_COLOURS, PIC_H, PIC_W } from './drawn-screens.mjs'
import { routeToStage, seerrStage } from './seerr-stage.mjs'
import { SCENES } from './scenes.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const HELP = path.join(ROOT, 'src/features/help')
const MANIFEST = path.join(HELP, 'shots.gen.json')
const PORT = 5611
const APP = `http://localhost:${PORT}`
/** A second dev server without the sign-up mock (the mock also stands in for Seerr access): the request guide's pages. */
const PLAIN_PORT = 5613
const PLAIN_APP = `http://localhost:${PLAIN_PORT}`
/** The phone the pictures show: a common Android size; pictures are 2x (780x1688). */
export const PHONE = { width: 390, height: 844, scale: 2 }

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : def
}
const LANGS = arg('lang', 'he,en').split(',')
const ONLY = arg('guide', null)
const log = (...a) => console.log('[help-shots]', ...a)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function devServer(port = PORT, mock = true) {
  const app = `http://localhost:${port}`
  try {
    if ((await fetch(app)).ok) return null
  } catch {}
  const child = spawn(process.platform === 'win32' ? 'cmd.exe' : 'sh', [process.platform === 'win32' ? '/c' : '-c', `npx vite --host 127.0.0.1 --port ${port} --strictPort`], {
    cwd: ROOT,
    // the sign-up mock stands in for our server's sign-up and reset routes (guides 1 and 2; development only)
    env: { ...process.env, WW_VITE_CACHE: `node_modules/.vite-${port}`, ...(mock ? { VITE_SIGNUP_MOCK: '1' } : {}) },
    stdio: 'ignore',
    windowsHide: true,
  })
  for (let i = 0; i < 120; i++) {
    await sleep(500)
    try {
      if ((await fetch(app)).ok) return child
    } catch {}
  }
  throw new Error('dev server did not start')
}

function stopServer(child) {
  if (!child) return
  // waited for: the tool's process ends right after, and an unawaited taskkill can be cut off with it
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
    } catch {}
  }
  else child.kill()
}

/**
 * The box of `locator` as fractions of the page's viewport, or null. A box that overshoots an edge by less than 1% of
 * the picture (a control flush with the screen edge) is clipped to the picture; a larger miss is left for the caller.
 */
async function spotOf(locator) {
  if (!locator) return null
  const b = await locator.boundingBox()
  if (!b) return null
  const r = (n) => Math.round(n * 10000) / 10000
  let x0 = b.x / PHONE.width
  let y0 = b.y / PHONE.height
  let x1 = (b.x + b.width) / PHONE.width
  let y1 = (b.y + b.height) / PHONE.height
  const near = (v, edge) => Math.abs(v - edge) < 0.01
  if (x0 < 0 && near(x0, 0)) x0 = 0
  if (y0 < 0 && near(y0, 0)) y0 = 0
  if (x1 > 1 && near(x1, 1)) x1 = 1
  if (y1 > 1 && near(y1, 1)) y1 = 1
  return { x: r(x0), y: r(y0), w: r(x1 - x0), h: r(y1 - y0) }
}

/**
 * The app's storage with the test server known and nobody signed in (the sign-in page's people list); `remember` keeps
 * the test account's circle there, without its sign-in.
 */
function signedOutStorage(sess, remember = false) {
  const kv = sessionStorageInit(sess)
  const stored = JSON.parse(kv['wholphin.session.v1'])
  if (remember) for (const u of Object.values(stored.state.users)) u.accessToken = null
  else stored.state.users = {}
  stored.state.mostRecent = { serverId: stored.state.mostRecent.serverId, userId: null }
  return { ...kv, 'wholphin.session.v1': JSON.stringify(stored) }
}

/**
 * A drawn scene (the designer's drawings, tools/help/drawn-screens.mjs): each picture is 328 x 392 HTML with its spot
 * already lit, made into a 656 x 784 picture with no spot of its own (the viewer draws no second ring).
 */
async function drawScene(scene, lang) {
  const pictures = scene.drawn(lang)
  if (!pictures.length) return
  const tmp = path.join(ROOT, 'shots/out/help/drawn-tmp')
  fs.mkdirSync(tmp, { recursive: true })
  const font = pathToFileURL(path.join(ROOT, 'node_modules/@fontsource-variable/roboto/files/roboto-latin-wght-normal.woff2')).href
  const context = await browser.newContext({ viewport: { width: PIC_W, height: PIC_H }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  try {
    for (const p of pictures) {
      const file = path.join(tmp, `${lang}-${p.shot}.html`)
      // the picture's own frame (border, radius) is the viewer's: drawn edge to edge here
      fs.writeFileSync(
        file,
        `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>@font-face{font-family:'Roboto';src:url('${font}') format('woff2');font-weight:100 900}html,body{margin:0;background:${DRAWN_COLOURS.bg}}body>div{border:none!important;border-radius:0!important}</style></head><body>${p.html}</body></html>`,
      )
      await page.goto(pathToFileURL(file).href)
      await page.evaluate(() => document.fonts.ready)
      const out = `${p.shot}.jpg`
      fs.mkdirSync(path.join(HELP, 'shots', lang), { recursive: true })
      await page.screenshot({ path: path.join(HELP, 'shots', lang, out), type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: PIC_W, height: PIC_H } })
      manifest[lang][p.shot] = { file: out, width: PIC_W * 2, height: PIC_H * 2, spot: null }
      log(lang, p.shot, 'drawn')
    }
  } finally {
    await context.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

const manifest = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : {}
const server = await devServer()
let plainServer = null
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] })
let failures = 0
try {
  for (const lang of LANGS) {
    const sess = await signIn(`help-shots-${lang}`)
    try {
      manifest[lang] ??= {}
      for (const scene of SCENES) {
        if (ONLY && scene.guide !== ONLY) continue
        if (scene.drawn) {
          await drawScene(scene, lang)
          continue
        }
        const context = await browser.newContext({
          viewport: { width: PHONE.width, height: PHONE.height },
          screen: { width: PHONE.width, height: PHONE.height },
          deviceScaleFactor: PHONE.scale,
          isMobile: true,
          hasTouch: true,
          locale: lang === 'he' ? 'he-IL' : 'en-US',
          timezoneId: 'Asia/Jerusalem',
          reducedMotion: 'reduce',
          userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
        })
        await context.addInitScript(
          (kv) => {
            if (sessionStorage.getItem('help-shots-init')) return
            sessionStorage.setItem('help-shots-init', '1')
            for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v)
          },
          scene.session === 'signedOut' ? signedOutStorage(sess) : scene.session === 'remembered' ? signedOutStorage(sess, true) : sessionStorageInit(sess),
        )
        // the sign-up mock with sign-ups and resets open, set before the app loads it
        if (scene.mock) await context.addInitScript(() => Object.assign(globalThis, { __wwSignupMockSettings: { open: true, resetOpen: true } }))
        // Request content (no Seerr sign-in): our server's routes and the Seerr stand-in, on the dev server without the mock
        let stage = null
        if (scene.seerr) {
          plainServer ??= (await devServer(PLAIN_PORT, false)) ?? false
          stage = seerrStage({ jellyfinUrl: TS.url, testUserId: sess.user.Id.replace(/-/g, '').toLowerCase(), permissions: scene.seerr.permissions })
          await routeToStage(context, stage, `localhost:${PLAIN_PORT}`)
        }
        const page = await context.newPage()
        try {
          const shots = await scene.run({ page, app: scene.seerr ? PLAIN_APP : APP, lang, sleep })
          for (const s of shots) {
            // the page as it is now: the target in view, settled, then the picture and where the spot is
            if (s.target?.scrollIntoViewIfNeeded) await s.target.scrollIntoViewIfNeeded().catch(() => {})
            await sleep(500)
            const spot = await spotOf(s.target ?? null)
            if (spot && (spot.x < 0 || spot.y < 0 || spot.x + spot.w > 1.001 || spot.y + spot.h > 1.001)) {
              throw new Error(`${s.shot}: the tap spot is outside the picture (${JSON.stringify(spot)})`)
            }
            const file = `${s.shot}.jpg`
            fs.mkdirSync(path.join(HELP, 'shots', lang), { recursive: true })
            await page.screenshot({ path: path.join(HELP, 'shots', lang, file), type: 'jpeg', quality: 78, animations: 'disabled', caret: 'hide' })
            manifest[lang][s.shot] = { file, width: PHONE.width * PHONE.scale, height: PHONE.height * PHONE.scale, spot }
            log(lang, s.shot, spot ? `spot ${JSON.stringify(spot)}` : 'no spot')
            if (s.after) await s.after()
          }
        } catch (e) {
          failures++
          log(lang, scene.guide, 'FAILED:', String(e.message).split('\n')[0])
          await page.screenshot({ path: path.join(ROOT, 'shots/out', `help-fail-${lang}-${scene.guide}.png`) }).catch(() => {})
        } finally {
          // leave whatever plays, so the server stops the session
          await page.goto(`${APP}/help`).catch(() => {})
          await sleep(800)
          await context.close()
          stage?.close()
        }
      }
    } finally {
      await jf(sess, '/Sessions/Logout', { method: 'POST' }).catch((e) => log('sign-out failed:', e.message))
      log(lang, 'signed out')
    }
  }
} finally {
  await browser.close()
  stopServer(server)
  if (plainServer) stopServer(plainServer)
  // keys sorted so the file changes only where a picture changed
  const sorted = Object.fromEntries(
    Object.keys(manifest)
      .sort()
      .map((l) => [l, Object.fromEntries(Object.keys(manifest[l]).sort().map((k) => [k, manifest[l][k]]))]),
  )
  fs.writeFileSync(MANIFEST, JSON.stringify(sorted, null, 2) + '\n')
}
if (failures) {
  log(failures, 'scene(s) failed')
  process.exit(1)
}
