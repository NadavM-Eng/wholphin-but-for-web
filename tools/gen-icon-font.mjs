// Builds the icon font the app ships (src/theme/fonts/wholphin-icons.woff2): only the Font Awesome Free Solid glyphs the code uses (src/ui/icons/faCodepoints.ts), cut from the full font src/theme/fonts/fa_solid_900.ttf.
//   node tools/gen-icon-font.mjs
// Needs Python 3 with fonttools and brotli (`pip install fonttools brotli`; PYTHON and PYTHONPATH are honoured).
// Run it after adding an icon to faCodepoints.ts; tools/gen-icon-font.test.ts fails until the font has it.
import { execFileSync } from 'node:child_process'
import { statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FA_CODEPOINTS } from '../src/ui/icons/faCodepoints.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const SOURCE = path.join(root, 'src/theme/fonts/fa_solid_900.ttf')
export const OUTPUT = path.join(root, 'src/theme/fonts/wholphin-icons.woff2')

// The SIL Open Font License lets a modified font (a subset is one) be shipped under its own name; the copyright
// line stays, and the licence goes into the font's name records next to it (THIRD-PARTY-NOTICES.md and the
// app's licence page list Font Awesome Free under OFL-1.1).
const PY = `
import sys
from fontTools import subset
from fontTools.ttLib import TTFont
src, out, codes = sys.argv[1], sys.argv[2], [int(c, 16) for c in sys.argv[3].split(',')]
opts = subset.Options()
opts.flavor = 'woff2'
opts.layout_features = []
opts.hinting = False
opts.glyph_names = False
opts.notdef_outline = True
opts.name_IDs = ['*']
opts.name_languages = ['*']
opts.name_legacy = True
font = TTFont(src)
missing = [hex(c) for c in codes if c not in font.getBestCmap()]
if missing:
    sys.exit('not in the full font: ' + ', '.join(missing))
sub = subset.Subsetter(options=opts)
sub.populate(unicodes=codes)
sub.subset(font)
name = font['name']
version = str(name.getName(5, 3, 1, 0x409) or '')
renamed = {1: 'Wholphin Web Icons', 3: 'Wholphin Web Icons (Font Awesome Free 6 Solid subset)', 4: 'Wholphin Web Icons', 6: 'WholphinWebIcons', 16: 'Wholphin Web Icons'}
for rec in name.names:
    if rec.nameID in renamed:
        rec.string = renamed[rec.nameID]
for pid, eid, lid in {(r.platformID, r.platEncID, r.langID) for r in name.names}:
    name.setName('This Font Software is a subset of Font Awesome Free 6 Solid (Fonticons, Inc., https://fontawesome.com), licensed under the SIL Open Font License, Version 1.1.', 13, pid, eid, lid)
    name.setName('https://openfontlicense.org', 14, pid, eid, lid)
font.flavor = 'woff2'
font.save(out)
print(len(font.getGlyphOrder()), 'glyphs')
`

export function generate() {
  const codes = [...new Set(Object.values(FA_CODEPOINTS))].sort((a, b) => a - b).map((c) => c.toString(16))
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
  const out = execFileSync(python, ['-c', PY, SOURCE, OUTPUT, codes.join(',')], { encoding: 'utf8' }).trim()
  return { codepoints: codes.length, glyphs: out, bytes: statSync(OUTPUT).size }
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/').replace(/^(?!\/)/, '/')}` || process.argv[1]?.endsWith('gen-icon-font.mjs')) {
  const r = generate()
  console.log(`wrote ${path.relative(root, OUTPUT)}: ${r.codepoints} code points, ${r.glyphs}, ${r.bytes} bytes (full font ${statSync(SOURCE).size})`)
}
