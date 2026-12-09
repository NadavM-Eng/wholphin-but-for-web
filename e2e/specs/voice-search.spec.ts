// Voice search with a stand-in for the browser's SpeechRecognition (no microphone, no speech service): the transcript
// fills the search box and searches; a browser whose speech service fails, and Brave, ask before the on-device
// model's download, and nothing is fetched from the model hub until the viewer agrees.
import type { Page } from '@playwright/test'
import { TAG, expect, test } from '../fixtures'

type Behaviour = { text?: string; error?: string }

/** Replaces SpeechRecognition with one that starts, then hears `text` or fails with `error`; records its `lang`. */
async function fakeRecognizer(page: Page, behaviour: Behaviour) {
  await page.addInitScript((b: Behaviour) => {
    type Handler = ((e?: unknown) => void) | null
    class FakeRecognition {
      lang = ''
      continuous = false
      interimResults = false
      maxAlternatives = 1
      onstart: Handler = null
      onaudiostart: Handler = null
      onspeechend: Handler = null
      onresult: Handler = null
      onerror: Handler = null
      onend: Handler = null
      start() {
        document.documentElement.dataset.voiceLang = this.lang
        setTimeout(() => {
          this.onstart?.()
          this.onaudiostart?.()
        }, 50)
        setTimeout(() => {
          if (b.error) {
            this.onerror?.({ error: b.error })
            this.onend?.()
            return
          }
          this.onspeechend?.()
          this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: b.text ?? '' }], { isFinal: true })] })
          this.onend?.()
        }, 300)
      }
      stop() {}
      abort() {}
    }
    Object.defineProperty(window, 'SpeechRecognition', { value: FakeRecognition, configurable: true })
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeRecognition, configurable: true })
  }, behaviour)
}

const mic = (page: Page) => page.locator('[data-page-root]').getByRole('button', { name: 'Voice search', exact: true })
const field = (page: Page) => page.locator('[data-page-root]').getByRole('textbox', { name: 'Search' }).or(page.locator('[data-page-root]').getByRole('searchbox', { name: 'Search' })).first()

/** Counts requests to the model hub (the on-device model must not download before the viewer agrees). */
function hubRequests(page: Page): () => number {
  let n = 0
  page.on('request', (r) => {
    if (/^https:\/\/([a-z0-9-]+\.)*(huggingface\.co|hf\.co)\//.test(r.url())) n++
  })
  return () => n
}

test("the browser's recognizer fills the search box and searches, listening in the app's language", { tag: [TAG.desktop] }, async ({ page, app }) => {
  await fakeRecognizer(page, { text: 'Spring' })
  await app.goto('/search')
  await app.activate(mic(page))
  await expect(field(page)).toHaveValue('Spring')
  await expect(page).toHaveURL(/[?&]q=Spring(&|$)/)
  await expect(page.getByRole('dialog', { name: 'Voice search' })).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.dataset.voiceLang)).toBe('en-US')
})

test("a browser whose speech service fails offers the on-device recognizer; Cancel downloads nothing", { tag: [TAG.desktop] }, async ({ page, app }) => {
  const hub = hubRequests(page)
  await fakeRecognizer(page, { error: 'network' })
  await app.goto('/search')
  await app.activate(mic(page))
  const dialog = page.getByRole('dialog', { name: 'Voice search' })
  await expect(dialog.locator('[data-voice-download]')).toBeVisible()
  await expect(dialog).toContainText('one-time download (90 MB)')
  await app.activate(dialog.getByRole('button', { name: 'Cancel' }))
  await expect(dialog).toBeHidden()
  expect(hub()).toBe(0)
  expect(await page.evaluate(() => localStorage.getItem('wholphin.voice.onDevice.v1'))).toBeNull()
})

test('Brave goes straight to the on-device question (its SpeechRecognition has no service behind it)', { tag: [TAG.desktop] }, async ({ page, app }) => {
  const hub = hubRequests(page)
  await fakeRecognizer(page, { text: 'never used' })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'brave', { value: { isBrave: () => Promise.resolve(true) }, configurable: true })
  })
  await app.goto('/search')
  await app.activate(mic(page))
  const dialog = page.getByRole('dialog', { name: 'Voice search' })
  await expect(dialog).toContainText('one-time download (90 MB)')
  await expect(dialog.locator('[data-voice-download]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.dataset.voiceLang ?? null)).toBeNull()
  expect(hub()).toBe(0)
})
