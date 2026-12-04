#!/usr/bin/env node
// Creates, starts (no window, no sound, no internet), prepares, and stops the phone emulator used to test the app in Chrome.
// Usage: node tools/android/emulator.mjs <create|start|stop|status|prep>
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  AVD_HOME, AVD_NAME, CHROME, EMULATOR, EMU_PORT, IMAGE, OUT, SDK, SERIAL,
  booted, env, forwardPorts, running, sh, sleep, adb,
} from './common.mjs'

const log = (...a) => console.log('[android]', ...a)
const avdDir = path.join(AVD_HOME, AVD_NAME + '.avd')

/** Writes the AVD by hand (avdmanager trips over the TV image's missing devices.xml): Pixel-sized, 2 cores, 2 GB, no audio. */
function create() {
  if (fs.existsSync(path.join(avdDir, 'config.ini'))) { log('AVD exists:', avdDir); return }
  if (!fs.existsSync(path.join(SDK, ...IMAGE.split(';')))) {
    console.error(`System image ${IMAGE} is not installed. Installing it is a download: ask the owner first.`)
    process.exit(2)
  }
  fs.mkdirSync(avdDir, { recursive: true })
  const target = /AndroidVersion\.ApiLevel=(\S+)/.exec(fs.readFileSync(path.join(SDK, ...IMAGE.split(';'), 'source.properties'), 'utf8'))?.[1]
  fs.writeFileSync(path.join(AVD_HOME, AVD_NAME + '.ini'), `avd.ini.encoding=UTF-8\npath=${avdDir}\ntarget=android-${target}\n`)
  const cfg = {
    'avd.ini.encoding': 'UTF-8', 'abi.type': 'x86_64', 'hw.cpu.arch': 'x86_64', 'hw.cpu.ncore': 2, 'hw.ramSize': '2G',
    'vm.heapSize': '228M', 'image.sysdir.1': IMAGE.split(';').join('\\') + '\\', 'tag.id': 'google_apis_playstore',
    'PlayStore.enabled': 'no', 'target': `android-${target}`,
    // 1080x2424 @ 420 dpi = 411x923 CSS px in Chrome (a common phone size)
    'hw.lcd.width': 1080, 'hw.lcd.height': 2424, 'hw.lcd.density': 420, 'hw.initialOrientation': 'portrait',
    'hw.device.manufacturer': 'Google', 'hw.device.name': 'pixel_9a', 'hw.screen': 'multi-touch', 'hw.mainKeys': 'no',
    'hw.keyboard': 'no', 'hw.dPad': 'no', 'hw.trackBall': 'no', 'hw.accelerometer': 'yes', 'hw.gyroscope': 'yes',
    'hw.audioInput': 'no', 'hw.audioOutput': 'no', 'hw.camera.back': 'none', 'hw.camera.front': 'none', 'hw.gps': 'no',
    'hw.sdCard': 'no', 'hw.gpu.enabled': 'yes', 'hw.gpu.mode': 'auto', 'showDeviceFrame': 'no',
    'disk.dataPartition.size': '4G', 'userdata.useQcow2': 'yes', 'hw.useext4': 'yes',
    'fastboot.forceColdBoot': 'yes', 'fastboot.forceFastBoot': 'no', 'firstboot.saveToLocalSnapshot': 'no',
    'firstboot.bootFromDownloadableSnapshot': 'no',
  }
  fs.writeFileSync(path.join(avdDir, 'config.ini'), Object.entries(cfg).map(([k, v]) => `${k}=${v}`).join('\n') + '\n')
  log('AVD written:', avdDir)
}

/** Device settings applied after every boot: silent, awake, Chrome without its first-run screens. */
function prep() {
  // media, ring, notification, alarm and system volumes at zero (the emulator also runs with -no-audio)
  // (`cmd media_session volume --set` is ignored on this image; the volume-down key works)
  for (let i = 0; i < 16; i++) sh('input keyevent 25', { allowFail: true })
  const vol = /volume is (\d+)/.exec(sh('cmd media_session volume --stream 3 --get', { allowFail: true }))?.[1]
  if (vol !== '0') console.error('[android] WARNING: media volume is', vol, '(expected 0)')
  sh('settings put system screen_off_timeout 2147483647')
  sh('svc power stayon true')
  sh('settings put system accelerometer_rotation 0')
  sh('settings put system user_rotation 0')
  sh('settings put system font_scale 1.0')
  // Chrome reads /data/local/tmp/chrome-command-line only while it is the debug app.
  sh(`am set-debug-app --persistent ${CHROME}`, { allowFail: true })
  sh(`echo '_ --disable-fre --no-default-browser-check --no-first-run --disable-signin-promo --deny-permission-prompts' > /data/local/tmp/chrome-command-line`)
  sh('chmod 644 /data/local/tmp/chrome-command-line', { allowFail: true })
  sh('input keyevent 224', { allowFail: true }) // wake
  sh('wm dismiss-keyguard', { allowFail: true })
  forwardPorts()
  log('prepared:', sh('wm size').replace(/\n/g, ' '), sh('wm density').replace(/\n/g, ' '))
}

async function start() {
  create()
  if (booted()) { log('already running'); prep(); return }
  const args = [
    '-avd', AVD_NAME, '-port', String(EMU_PORT),
    '-no-window', '-no-audio', '-no-boot-anim', '-no-snapshot',
    '-cores', '2', '-memory', '2048', '-gpu', 'swiftshader_indirect',
    // No DNS server: the device reaches the host by address (10.0.2.2, or localhost through adb reverse) but
    // cannot fetch updates, so it downloads nothing.
    '-dns-server', '127.0.0.1',
    '-no-metrics',
    // without this the emulator backs the guest RAM with a 2-4 GB file under snapshots/ even with -no-snapshot
    '-feature', '-QuickbootFileBacked',
  ]
  fs.mkdirSync(OUT, { recursive: true })
  const logFd = fs.openSync(path.join(OUT, 'emulator.log'), 'a')
  const child = spawn(EMULATOR, args, { detached: true, stdio: ['ignore', logFd, logFd], env: env(), windowsHide: true })
  child.unref()
  log('launched pid', child.pid, '- waiting for boot')
  const t0 = Date.now()
  while (Date.now() - t0 < 10 * 60_000) {
    await sleep(4000)
    if (booted()) break
  }
  if (!booted()) { console.error('boot timeout; see', path.join(OUT, 'emulator.log')); process.exit(1) }
  await sleep(4000)
  prep()
  log('booted in', Math.round((Date.now() - t0) / 1000), 's')
}

async function stop() {
  if (!running()) { log('not running'); return }
  try { adb(['forward', '--remove-all'], { allowFail: true }); adb(['reverse', '--remove-all'], { allowFail: true }) } catch { /* ignore */ }
  adb(['emu', 'kill'], { allowFail: true })
  for (let i = 0; i < 30 && running(); i++) await sleep(1000)
  log(running() ? 'still running (kill sent)' : 'stopped')
  // a RAM file left by an older start (see '-feature -QuickbootFileBacked' above) is not needed between runs
  if (!running()) fs.rmSync(path.join(avdDir, 'snapshots'), { recursive: true, force: true })
}

function status() {
  const out = { avd: fs.existsSync(path.join(avdDir, 'config.ini')), serial: SERIAL, running: running(), booted: booted() }
  if (out.booted) {
    out.android = sh('getprop ro.build.version.release')
    out.chrome = /versionName=(\S+)/.exec(sh(`dumpsys package ${CHROME}`))?.[1] ?? null
    out.size = sh('wm size').replace(/\n/g, ' ')
    out.density = sh('wm density').replace(/\n/g, ' ')
  }
  console.log(JSON.stringify(out, null, 2))
}

const table = { create, start, stop, status, prep }
const [cmd] = process.argv.slice(2)
if (!table[cmd]) { console.error('usage: node tools/android/emulator.mjs <create|start|stop|status|prep>'); process.exit(1) }
await table[cmd]()
