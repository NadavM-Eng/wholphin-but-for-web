// Copies the designer's drawing code (their GD boards' generator: gen/guides.mjs, and the colours, icons and svg helper of gen/calendar.mjs, in the designer's git-ignored work folder) into tools/help/drawn-screens.mjs. Run after the designer changes the guide drawings: node tools/help/copy-drawings.mjs, then tools/help/shots.mjs.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const GEN = process.env.HELP_DRAWINGS_DIR ?? path.join(ROOT, 'shots/out/lead/admin-mock2/gen')
const lines = (f) => fs.readFileSync(f, 'utf8').split(/\r?\n/)
const cal = lines(path.join(GEN, 'calendar.mjs'))
const g = lines(path.join(GEN, 'guides.mjs'))
function block(src, startsWith) {
  const start = src.findIndex((l) => l.startsWith(startsWith))
  if (start < 0) throw new Error(`not found: ${startsWith}`)
  let end = start
  while (end < src.length && src[end].trimEnd() !== '};') end++
  if (end >= src.length) throw new Error(`no end for: ${startsWith}`)
  return src.slice(start, end + 1)
}
const svgLine = cal.find((l) => l.startsWith('const svg = '))
const from = g.findIndex((l) => l.startsWith('let HE = true;'))
const to = g.findIndex((l) => l.startsWith('// ---------- boards'))
if (!svgLine || from < 0 || to < 0) throw new Error('markers missing')
const head = [
  "// The designer's drawn screens for the Help guides (a copy of the GD boards' generator: gen/guides.mjs, with the colours, icons and svg helper of gen/calendar.mjs, 2026-12-09), used by tools/help/shots.mjs for the steps no real screen can show (the TV and the phone camera of guide 3, Hebrew subtitles).",
  "/* eslint-disable no-unused-vars -- the designer's code as it is: helpers of their boards stay unused here */",
  "// Re-copy it from the designer's generator when the boards change (node tools/help/copy-drawings.mjs); the drawings are not edited here.",
  '',
]
const tail = [
  '',
  '/** The step picture of guide n (1-based), step i (0-based, or "alt" for the extra card), drawn in Hebrew or English: 328 x 392 HTML with the spot lit. */',
  'export function drawnPicture(n, i, he) {',
  '  HE = he',
  '  const g = GUIDES.find((x) => x.id === n)',
  "  const s = i === 'alt' ? g.alt.step : g.steps[i]",
  '  const step = he ? s : [s[0], pickTarget(g, s[1]), ...s.slice(2)]',
  '  return picture(step)',
  '}',
  '',
  'export { M as DRAWN_COLOURS, PIC_W, PIC_H }',
  '',
]
const body = [...block(cal, 'const M = {'), ...block(cal, 'const I = {'), svgLine, '', ...g.slice(from, to)]
fs.writeFileSync(`${ROOT}/tools/help/drawn-screens.mjs`, [...head, ...body, ...tail].join('\n'))
console.log('written', head.length + body.length + tail.length, 'lines')
