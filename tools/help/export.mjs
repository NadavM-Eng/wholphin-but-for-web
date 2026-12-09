// Draws the Help guides as pictures to send on WhatsApp (designer, GD-WhatsApp): one 1080 x 1350 JPEG per step (the guide name and "3 / 7", the picture cropped around the spot with the rest dimmed and the spot ringed, the sentence, "Wholphin Web · Help"), named 1.jpg … n.jpg so they go as one album in order, into the git-ignored shots/out/help/<lang>/<guide>/.
//
//   node tools/heavy-lock.mjs run "help: guide pictures" -- node tools/help/export.mjs [--lang he,en] [--guide watch]
//
// Reads src/features/help/guides.json (the guides and steps), texts/<lang>.json (the sentences), shots.gen.json (the
// pictures and spots) and the app's PURPLE theme and fixed colours (src/theme/tokens.css). Headless Chromium, no network.
// Guides with a step that has no picture yet are skipped and named.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const HELP = path.join(ROOT, 'src/features/help')
const OUT = path.join(ROOT, 'shots/out/help')
/** 4:5 portrait (designer): WhatsApp shows it full width on a phone, sharp after its compression. */
const WIDTH = 1080
const HEIGHT = 1350
/** The picture frame's shape, as in the app (src/features/help/crop.ts). */
const FRAME_W = 328
const FRAME_H = 392

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : def
}
const LANGS = arg('lang', 'he,en').split(',')
const ONLY = arg('guide', null)

const read = (p) => JSON.parse(fs.readFileSync(path.join(HELP, p), 'utf8'))
const { guides } = read('guides.json')
const manifest = read('shots.gen.json')
const texts = (lang) => ({ ...read('texts/en.json'), ...(lang === 'en' ? {} : read(`texts/${lang}.json`)) })
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
/** A sentence as HTML: escaped, with its <bdi> marks kept. */
const sentenceHtml = (s) => esc(s).replace(/&lt;(\/?)bdi&gt;/g, '<$1bdi>')
/** The pictures' language: the page's, or for a guide shown in the other language (guide 6) the other one. */
const pictureLang = (g, lang) => (g.otherLanguage ? (lang === 'he' ? 'en' : 'he') : lang)

/** The slice of the picture the frame shows (same as cropFor in src/features/help/crop.ts). */
function cropFor(shot) {
  const height = Math.min(1, (FRAME_H / FRAME_W) * (shot.width / shot.height))
  const s = shot.spot
  const centre = s ? s.y + s.h / 2 : 0
  const top = Math.min(Math.max(centre - height / 2, 0), 1 - height)
  return { top, height }
}

function pageHtml({ lang, title, counter, sentence, imageUrl, shot }) {
  const rtl = lang === 'he' || lang === 'ar'
  const crop = cropFor(shot)
  const s = shot.spot
  const spot = s
    ? `<span class="spot" style="left:${s.x * 100}%;width:${s.w * 100}%;top:${((s.y - crop.top) / crop.height) * 100}%;height:${(s.h / crop.height) * 100}%"><span class="dot"></span></span>`
    : ''
  const tokens = pathToFileURL(path.join(ROOT, 'src/theme/tokens.css')).href
  const font = pathToFileURL(path.join(ROOT, 'node_modules/@fontsource-variable/roboto/files/roboto-latin-wght-normal.woff2')).href
  // 432 x 540 as drawn on the board, scaled 2.5x to 1080 x 1350
  return `<!doctype html><html lang="${lang}" dir="${rtl ? 'rtl' : 'ltr'}" data-theme="PURPLE"><head><meta charset="utf-8">
<link rel="stylesheet" href="${tokens}">
<style>
@font-face { font-family: 'Roboto Variable'; src: url('${font}') format('woff2'); font-weight: 100 900; }
html, body { margin: 0; background: var(--c-surface); }
.card { box-sizing: border-box; width: 432px; height: 540px; zoom: 2.5; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 18px 20px;
  background: var(--c-surface); color: var(--c-on-surface); font-family: 'Roboto Variable', 'Segoe UI', 'Noto Sans Hebrew', Arial, sans-serif; }
.top { align-self: stretch; display: flex; align-items: center; justify-content: space-between; font-size: 17px; }
.top b { font-weight: 700; }
.count { font-weight: 500; color: var(--c-primary); }
.frame { position: relative; box-sizing: border-box; width: ${FRAME_W * 0.96}px; aspect-ratio: ${FRAME_W} / ${FRAME_H}; border-radius: 16px; border: 1px solid var(--fx-m3-outline-variant); overflow: hidden; background: var(--c-surface-variant); flex: none; }
.frame img { position: absolute; inset-inline: 0; width: 100%; display: block; top: ${(-crop.top / crop.height) * 100}%; }
.spot { position: absolute; border-radius: 10px; box-shadow: 0 0 0 3px rgb(from var(--fx-help-dim) r g b), 0 0 0 7px var(--fx-help-spot), 0 0 0 2000px var(--fx-help-dim); }
.dot { position: absolute; inset-block-end: -17px; inset-inline-end: -17px; box-sizing: border-box; width: 34px; height: 34px; border-radius: 50%;
  border: 3px solid var(--fx-help-spot); background: radial-gradient(circle, var(--fx-help-spot) 0 5px, rgb(from var(--fx-help-dim) r g b / 0.5) 5.5px); }
.sentence { margin: 0; align-self: stretch; font-size: 22px; line-height: 30px; font-weight: 500; text-align: start; }
.foot { margin-top: auto; align-self: stretch; font-size: 12px; color: var(--c-on-surface-variant); text-align: end; }
</style></head><body><div class="card">
<div class="top"><b>${esc(title)}</b><span class="count" dir="ltr">${esc(counter)}</span></div>
<div class="frame"><img src="${imageUrl}" alt="">${spot}</div>
<p class="sentence">${sentenceHtml(sentence)}</p>
<span class="foot">Wholphin Web · ${esc(texts(lang).web_help_title)}</span>
</div></body></html>`
}

const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] })
let made = 0
const skipped = []
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 })
  for (const lang of LANGS) {
    const tx = texts(lang)
    for (const g of guides) {
      if (ONLY && g.id !== ONLY) continue
      const plang = pictureLang(g, lang)
      const missing = g.steps.filter((s) => !manifest[plang]?.[s.shot])
      if (g.waitsFor || missing.length) {
        skipped.push(`${lang}/${g.id}${g.waitsFor ? ` (waits for ${g.waitsFor})` : ` (no picture yet: ${missing.map((s) => s.shot).join(', ')})`}`)
        continue
      }
      const dir = path.join(OUT, lang, g.id)
      fs.rmSync(dir, { recursive: true, force: true })
      fs.mkdirSync(dir, { recursive: true })
      for (const [i, step] of g.steps.entries()) {
        const shot = manifest[plang][step.shot]
        const html = pageHtml({
          lang,
          title: tx[g.title] ?? g.title,
          counter: `${i + 1} / ${g.steps.length}`,
          sentence: tx[step.text] ?? step.text,
          imageUrl: pathToFileURL(path.join(HELP, 'shots', plang, shot.file)).href,
          shot,
        })
        const file = path.join(dir, 'page.html')
        fs.writeFileSync(file, html)
        await page.goto(pathToFileURL(file).href)
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({ path: path.join(dir, `${i + 1}.jpg`), type: 'jpeg', quality: 88, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } })
        made++
      }
      fs.rmSync(path.join(dir, 'page.html'), { force: true })
      console.log('[help-export]', lang, g.id, '->', path.relative(ROOT, dir))
    }
  }
} finally {
  await browser.close()
}
console.log('[help-export]', made, 'pictures')
if (skipped.length) console.log('[help-export] skipped:', skipped.join('; '))
