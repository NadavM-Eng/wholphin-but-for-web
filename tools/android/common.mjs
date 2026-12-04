// Shared paths and adb helpers for driving Chrome on the headless Android phone emulator (plain Node ESM, no deps).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
/** Everything this tooling writes (AVD, logs, pictures) lives here; `shots/out/` is git-ignored. */
export const OUT = path.join(ROOT, 'shots', 'out', 'android')
export const AVD_HOME = path.join(OUT, 'avd')
export const AVD_NAME = 'wholphin_phone'
/** Google APIs + Play image: it ships a current Chrome (an AOSP image has only an old WebView browser). */
export const IMAGE = 'system-images;android-37.2-beta3;google_apis_playstore_ps16k;x86_64'
export const EMU_PORT = 5584 // console port; the adb serial is emulator-5584
export const SERIAL = `emulator-${EMU_PORT}`
/** Host port forwarded to Chrome's DevTools socket on the device. */
export const CDP_PORT = 9333
export const CHROME = 'com.android.chrome'

// The SDK comes only from the standard environment variables (no machine path in the repository).
function sdkRoot() {
  const dir = (process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '').trim()
  if (!dir || !fs.existsSync(dir)) {
    console.error('android: set ANDROID_HOME (or ANDROID_SDK_ROOT) to the Android SDK folder (cmdline-tools, emulator, platform-tools).')
    process.exit(1)
  }
  return dir
}
export const SDK = sdkRoot()
const EXT = process.platform === 'win32' ? '.exe' : ''
export const ADB = path.join(SDK, 'platform-tools', 'adb' + EXT)
export const EMULATOR = path.join(SDK, 'emulator', 'emulator' + EXT)

export function env() {
  return { ...process.env, ANDROID_SDK_ROOT: SDK, ANDROID_HOME: SDK, ANDROID_AVD_HOME: AVD_HOME }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Runs adb against the emulator; returns stdout (utf8, or a Buffer with { binary: true }). */
export function adb(args, opts = {}) {
  const r = spawnSync(ADB, ['-s', SERIAL, ...args], {
    encoding: opts.binary ? 'buffer' : 'utf8',
    env: env(),
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
    timeout: opts.timeout ?? 60_000,
  })
  if (r.status !== 0 && !opts.allowFail) {
    const err = opts.binary ? String(r.stderr) : r.stderr
    throw new Error(`adb ${args.join(' ')} failed: ${err || r.error || r.status}`)
  }
  return r.stdout
}
export const sh = (cmd, opts) => String(adb(['shell', cmd], opts) ?? '').trim()

export function running() {
  const r = spawnSync(ADB, ['devices'], { encoding: 'utf8', windowsHide: true })
  return new RegExp(SERIAL + '\\s+device').test(r.stdout || '')
}
export function booted() {
  return running() && sh('getprop sys.boot_completed', { allowFail: true }) === '1'
}

/** Screen size in device pixels for the current rotation, and the density (px per dp). */
export function screen() {
  const size = /(\d+)x(\d+)/.exec(sh('wm size').split('\n').pop())
  const dens = /(\d+)\s*$/.exec(sh('wm density').split('\n').pop())
  const w = Number(size[1]), h = Number(size[2])
  const rot = Number(/mCurrentRotation=(?:ROTATION_)?(\d+)/.exec(sh('dumpsys window displays', { allowFail: true }) || '')?.[1] ?? 0)
  const landscape = rot === 1 || rot === 3 || rot === 90 || rot === 270
  return { width: landscape ? h : w, height: landscape ? w : h, density: Number(dens[1]) / 160, landscape }
}

/** Saves a PNG of the device screen to shots/out/android/<name>.png and returns the path. */
export function screencap(name) {
  const file = path.join(OUT, name.endsWith('.png') ? name : name + '.png')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, adb(['exec-out', 'screencap', '-p'], { binary: true }))
  return file
}

/** Opens an address in Chrome (a new tab or the current one, as Chrome decides for a VIEW intent). */
export function openUrl(url) {
  sh(`am start -a android.intent.action.VIEW -n ${CHROME}/com.google.android.apps.chrome.Main -d '${url}'`)
}

/** Forwards CDP_PORT on the host to Chrome's DevTools socket and maps the app ports so `localhost` works on the device. */
export function forwardPorts(ports = [5173, 8097]) {
  adb(['forward', `tcp:${CDP_PORT}`, 'localabstract:chrome_devtools_remote'])
  for (const p of ports) adb(['reverse', `tcp:${p}`, `tcp:${p}`])
}
