// Drives Chrome on the phone emulator: Playwright over Chrome's DevTools socket to read the page, real Android touch input (adb) to use it.
//
//   import { Phone } from './phone.mjs'
//   const phone = await Phone.connect()          // emulator started with `node tools/android/emulator.mjs start`
//   await phone.goto('http://localhost:5173/')    // or phone.open(url): the address typed through an Android intent
//   await phone.tap('role=button[name="Add Server"]')
//   phone.shot('signin/portrait')                 // shots/out/android/signin/portrait.png
//   await phone.close()                           // disconnects; Chrome keeps running on the device
import { chromium } from 'playwright'
import { CDP_PORT, adb, forwardPorts, openUrl, screencap, sh, sleep } from './common.mjs'

const KEY = { back: 4, home: 3, enter: 66, escape: 111, del: 67, tab: 61, volumeDown: 25, appSwitch: 187 }

export class Phone {
  /** @param {import('playwright').Browser} browser @param {import('playwright').Page} page */
  constructor(browser, page) {
    this.browser = browser
    this.page = page
    /** console errors, page errors and failed requests seen since the last `takeLog()` */
    this.log = []
    this.cal = null
    this.watch(page)
  }

  static async connect() {
    forwardPorts()
    // after a fresh boot Chrome is not running yet, so its DevTools socket does not exist: start it and retry
    let browser = null
    for (let i = 0; i < 20 && !browser; i++) {
      try {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`)
      } catch (e) {
        if (i === 19) throw e
        if (i === 0) openUrl('about:blank')
        await sleep(1000)
      }
    }
    const ctx = browser.contexts()[0]
    const pages = ctx.pages()
    const page = pages[pages.length - 1] ?? (await ctx.newPage())
    const phone = new Phone(browser, page)
    ctx.on('page', (p) => { phone.page = p; phone.watch(p) })
    return phone
  }

  watch(page) {
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') this.log.push(`${m.type()}: ${m.text()}`) })
    page.on('pageerror', (e) => this.log.push(`pageerror: ${e.message}`))
    page.on('requestfailed', (r) => this.log.push(`requestfailed: ${r.method()} ${r.url()} ${r.failure()?.errorText ?? ''}`))
    page.on('response', (r) => { if (r.status() >= 400) this.log.push(`http ${r.status()}: ${r.request().method()} ${r.url()}`) })
  }

  takeLog() { const l = this.log; this.log = []; return l }

  /** Switches to the most recently opened tab. */
  current() {
    const pages = this.browser.contexts()[0].pages()
    if (pages.length && pages[pages.length - 1] !== this.page) { this.page = pages[pages.length - 1]; this.watch(this.page) }
    return this.page
  }

  /**
   * Switches to the tab Chrome shows. An Android VIEW intent can bring an older tab to the front instead of adding one,
   * so the last tab in the list is not always the one on screen: the visible document wins, else the last tab.
   */
  async foreground() {
    const pages = this.browser.contexts()[0].pages()
    for (const pg of [...pages].reverse()) {
      const visible = await pg.evaluate(() => document.visibilityState === 'visible').catch(() => false)
      if (visible) {
        if (pg !== this.page) { this.page = pg; this.watch(pg) }
        return this.page
      }
    }
    return this.current()
  }

  async goto(url) { this.cal = null; await this.page.goto(url, { waitUntil: 'load' }); await this.settle() }
  /** Opens the address the way a person does from outside (Android VIEW intent into Chrome). */
  async open(url) { openUrl(url); await sleep(2500); await this.foreground(); this.cal = null; await this.settle() }

  /** Waits for network quiet and two animation frames (no fixed long sleeps). */
  async settle(ms = 400) {
    try { await this.page.waitForLoadState('networkidle', { timeout: 8000 }) } catch { /* long polls */ }
    await this.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {})
    await sleep(ms)
  }

  // ---- coordinates: CSS px of the page -> device px of the screen ----

  /** Finds where the page sits on the screen: a transparent overlay catches one real tap, nothing in the app sees it. */
  async calibrate() {
    const sc = sh('wm size').split('\n').pop().match(/(\d+)x(\d+)/)
    const rot = Number(/mCurrentRotation=(?:ROTATION_)?(\d+)/.exec(sh('dumpsys window displays', { allowFail: true }))?.[1] ?? 0)
    const land = rot === 1 || rot === 3 || rot === 90 || rot === 270
    const W = land ? Number(sc[2]) : Number(sc[1]), H = land ? Number(sc[1]) : Number(sc[2])
    await this.page.evaluate(() => {
      const d = document.createElement('div')
      d.id = '__android_cal'
      d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:transparent;touch-action:none'
      window.__androidCal = null
      d.addEventListener('pointerdown', (e) => { window.__androidCal = { x: e.clientX, y: e.clientY }; e.preventDefault(); e.stopPropagation() }, true)
      d.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation() }, true)
      document.documentElement.appendChild(d)
    })
    const tx = Math.round(W / 2), ty = Math.round(H / 2)
    sh(`input tap ${tx} ${ty}`)
    let got = null
    for (let i = 0; i < 20 && !got; i++) { await sleep(100); got = await this.page.evaluate(() => window.__androidCal) }
    const m = await this.metrics()
    await this.page.evaluate(() => document.getElementById('__android_cal')?.remove())
    if (!got) throw new Error('calibration tap did not reach the page (a Chrome dialog in front?)')
    const offX = tx - (got.x - m.vx) * m.scale * m.dpr
    const offY = ty - (got.y - m.vy) * m.scale * m.dpr
    // the page's bottom edge stays put when the address bar slides away; its top moves
    this.cal = { offX, bottom: offY + m.ih * m.dpr, land, W, H }
    return this.cal
  }

  async metrics() {
    return this.page.evaluate(() => ({
      dpr: devicePixelRatio, ih: innerHeight, iw: innerWidth,
      vx: visualViewport?.offsetLeft ?? 0, vy: visualViewport?.offsetTop ?? 0, scale: visualViewport?.scale ?? 1,
    }))
  }

  async toScreen(x, y) {
    if (!this.cal) await this.calibrate()
    const m = await this.metrics()
    const offY = this.cal.bottom - m.ih * m.dpr
    return [Math.round(this.cal.offX + (x - m.vx) * m.scale * m.dpr), Math.round(offY + (y - m.vy) * m.scale * m.dpr)]
  }

  /** Center of an element in CSS px, scrolled into view first (selector string or Locator). */
  async center(target, { scroll = true } = {}) {
    const loc = typeof target === 'string' ? this.page.locator(target).first() : target
    if (scroll) await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {})
    const box = await loc.boundingBox({ timeout: 5000 })
    if (!box) throw new Error(`no box for ${target}`)
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box }
  }

  // ---- real touch input through Android ----

  async tapAt(x, y) {
    const m = await this.metrics()
    // a point outside the visible page would land on Chrome's toolbar or the status bar
    if (y < m.vy || y > m.vy + m.ih / m.scale || x < m.vx || x > m.vx + m.iw / m.scale) throw new Error(`tap at ${Math.round(x)},${Math.round(y)} is outside the visible page`)
    const [sx, sy] = await this.toScreen(x, y)
    sh(`input tap ${sx} ${sy}`)
  }
  async tap(target, opts) { const c = await this.center(target, opts); await this.tapAt(c.x, c.y); await this.settle(300); return c }
  async doubleTap(target) {
    const c = await this.center(target)
    const [sx, sy] = await this.toScreen(c.x, c.y)
    sh(`input tap ${sx} ${sy} && input tap ${sx} ${sy}`)
    await this.settle(300)
  }
  async longPress(target, ms = 900) {
    const c = await this.center(target)
    const [sx, sy] = await this.toScreen(c.x, c.y)
    sh(`input swipe ${sx} ${sy} ${sx} ${sy} ${ms}`)
    await this.settle(300)
    return c
  }
  /** A finger drag in CSS px (page coordinates of the viewport). */
  async swipe(x1, y1, x2, y2, ms = 300) {
    const [a, b] = await this.toScreen(x1, y1)
    const [c, d] = await this.toScreen(x2, y2)
    sh(`input swipe ${a} ${b} ${c} ${d} ${ms}`)
    await this.settle(300)
  }
  /** A drag in raw device px (for gestures that start at the screen edge, like the Back gesture). */
  rawSwipe(x1, y1, x2, y2, ms = 300) { sh(`input swipe ${x1} ${y1} ${x2} ${y2} ${ms}`) }
  /** Scrolls the page by a finger swipe from the middle; dy > 0 moves the content up (reveals what is below). */
  async scrollBy(dy, { x, y } = {}) {
    const m = await this.metrics()
    const cx = x ?? m.iw / 2, cy = y ?? m.ih / 2
    const half = Math.min(Math.abs(dy) / 2, m.ih * 0.35)
    await this.swipe(cx, cy + Math.sign(dy) * half, cx, cy - Math.sign(dy) * half, 350)
  }
  /** Two-finger pinch around a point (Chrome's touch emulation channel; adb cannot send two fingers). */
  async pinch(x, y, from = 40, to = 160, steps = 8) {
    const cdp = await this.page.context().newCDPSession(this.page)
    const pts = (d) => [{ x: x - d, y, id: 0 }, { x: x + d, y, id: 1 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) })
    for (let i = 1; i <= steps; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + ((to - from) * i) / steps) })
      await sleep(16)
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
    await this.settle(300)
  }

  /** Types text through the on-screen keyboard's input channel (the focused field must be tapped first). */
  async type(text) {
    for (const chunk of text.match(/.{1,20}/g) ?? []) {
      sh(`input text '${chunk.replace(/'/g, `'\\''`).replace(/ /g, '%s')}'`)
    }
    await this.settle(200)
  }
  key(name, times = 1) { for (let i = 0; i < times; i++) sh(`input keyevent ${KEY[name] ?? name}`) }
  async back() { this.key('back'); await sleep(500); await this.foreground(); await this.settle(300) }
  /** The Back gesture: a swipe in from the left screen edge. */
  async backGesture() {
    const H = this.cal?.H ?? 2424
    this.rawSwipe(2, Math.round(H / 2), 400, Math.round(H / 2), 250)
    await sleep(500); await this.settle(300)
  }
  keyboardShown() { return /mInputShown=true|isInputViewShown=true/.test(sh('dumpsys input_method', { allowFail: true })) }
  hideKeyboard() { if (this.keyboardShown()) this.key('back') }

  async rotate(landscape) {
    sh('settings put system accelerometer_rotation 0')
    sh(`settings put system user_rotation ${landscape ? 1 : 0}`)
    await sleep(1500); this.cal = null; await this.settle(300)
  }
  async fontScale(n) { sh(`settings put system font_scale ${n}`); await sleep(1500); this.cal = null; await this.settle(300) }

  shot(name) { return screencap(name) }

  /** Facts about the page that a phone must keep: no sideways scroll, where focus is, the viewport. */
  async facts() {
    return this.page.evaluate(() => {
      const se = document.scrollingElement
      const a = document.activeElement
      return {
        url: location.pathname + location.search,
        iw: innerWidth, ih: innerHeight, vvh: Math.round(visualViewport?.height ?? 0),
        hOverflow: se ? se.scrollWidth - se.clientWidth : 0,
        scrollY: Math.round(scrollY),
        active: a && a !== document.body ? `${a.tagName.toLowerCase()}${a.getAttribute('aria-label') ? `[${a.getAttribute('aria-label')}]` : ''} ${(a.textContent ?? '').trim().slice(0, 30)}` : null,
        focusVisible: !!document.querySelector(':focus-visible'),
      }
    })
  }

  async close() { await this.browser.close().catch(() => {}) }
}

export { adb, sh, sleep }
