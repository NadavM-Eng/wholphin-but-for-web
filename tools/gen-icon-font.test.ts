// @vitest-environment node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliDecompressSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { FA_CODEPOINTS } from '../src/ui/icons/faCodepoints.ts'
import { BUNDLED } from './gen-licenses.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FONT = path.join(root, 'src/theme/fonts/wholphin-icons.woff2')

/** WOFF2 table tags by their index in the table directory's flags (WOFF2 spec, "Known Table Tags"). */
const KNOWN_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill']

/** The decompressed tables of a WOFF2 file (cmap and name are never transformed). */
function woff2Tables(buf: Buffer): Map<string, Buffer> {
  expect(buf.toString('latin1', 0, 4)).toBe('wOF2')
  const numTables = buf.readUInt16BE(12)
  const compressed = buf.readUInt32BE(20)
  let p = 48
  const base128 = () => {
    let v = 0
    for (let i = 0; i < 5; i++) {
      const b = buf[p++]
      v = v * 128 + (b & 0x7f)
      if (!(b & 0x80)) return v
    }
    throw new Error('bad UIntBase128')
  }
  const dir: { tag: string; length: number }[] = []
  for (let i = 0; i < numTables; i++) {
    const flags = buf[p++]
    let tag = KNOWN_TAGS[flags & 0x3f]
    if ((flags & 0x3f) === 63) {
      tag = buf.toString('latin1', p, p + 4)
      p += 4
    }
    const version = (flags >> 6) & 3
    const orig = base128()
    const transformed = tag === 'glyf' || tag === 'loca' ? version === 0 : version !== 0
    dir.push({ tag: tag.trimEnd(), length: transformed ? base128() : orig })
  }
  const data = brotliDecompressSync(buf.subarray(p, p + compressed))
  const out = new Map<string, Buffer>()
  let off = 0
  for (const t of dir) {
    out.set(t.tag, data.subarray(off, off + t.length))
    off += t.length
  }
  return out
}

/** Every code point a cmap maps to a real glyph (formats 4 and 12). */
function cmapCodepoints(cmap: Buffer): Set<number> {
  const out = new Set<number>()
  const n = cmap.readUInt16BE(2)
  for (let i = 0; i < n; i++) {
    const sub = cmap.subarray(cmap.readUInt32BE(4 + i * 8 + 4))
    const format = sub.readUInt16BE(0)
    if (format === 4) {
      const segs = sub.readUInt16BE(6) / 2
      const end = 14
      const start = end + segs * 2 + 2
      const delta = start + segs * 2
      const range = delta + segs * 2
      for (let s = 0; s < segs; s++) {
        const e = sub.readUInt16BE(end + s * 2)
        const st = sub.readUInt16BE(start + s * 2)
        const d = sub.readUInt16BE(delta + s * 2)
        const ro = sub.readUInt16BE(range + s * 2)
        for (let c = st; c <= e && c !== 0xffff; c++) {
          const gid = ro === 0 ? (c + d) & 0xffff : sub.readUInt16BE(range + s * 2 + ro + (c - st) * 2)
          if (gid !== 0) out.add(c)
        }
      }
    } else if (format === 12) {
      const groups = sub.readUInt32BE(12)
      for (let g = 0; g < groups; g++) {
        const at = 16 + g * 12
        for (let c = sub.readUInt32BE(at); c <= sub.readUInt32BE(at + 4); c++) out.add(c)
      }
    }
  }
  return out
}

/** The Windows (UTF-16) name records of a font: nameID -> text. */
function names(table: Buffer): Map<number, string> {
  const out = new Map<number, string>()
  const count = table.readUInt16BE(2)
  const strings = table.readUInt16BE(4)
  for (let i = 0; i < count; i++) {
    const r = 6 + i * 12
    if (table.readUInt16BE(r) !== 3) continue
    const len = table.readUInt16BE(r + 8)
    const off = strings + table.readUInt16BE(r + 10)
    out.set(table.readUInt16BE(r + 6), table.subarray(off, off + len).swap16().toString('utf16le'))
  }
  return out
}

describe('the shipped icon font (tools/gen-icon-font.mjs)', () => {
  const tables = woff2Tables(readFileSync(FONT))

  it('has every icon the code can show (after adding one to faCodepoints.ts, run node tools/gen-icon-font.mjs)', () => {
    const have = cmapCodepoints(tables.get('cmap')!)
    const missing = Object.entries(FA_CODEPOINTS)
      .filter(([, code]) => !have.has(code))
      .map(([name, code]) => `${name} (0x${code.toString(16)})`)
    expect(missing).toEqual([])
  })

  it('is a subset: small, and only the glyphs the app uses', () => {
    expect(readFileSync(FONT).length).toBeLessThan(20_000)
    expect(cmapCodepoints(tables.get('cmap')!).size).toBe(new Set(Object.values(FA_CODEPOINTS)).size)
  })

  it("keeps Font Awesome's copyright and carries the SIL Open Font License notice, under its own name", () => {
    const n = names(tables.get('name')!)
    expect(n.get(0)).toContain('Font Awesome')
    expect(n.get(13)).toContain('SIL Open Font License, Version 1.1')
    expect(n.get(1)).toBe('Wholphin Web Icons')
    expect(BUNDLED.some((b) => b.name.startsWith('Font Awesome Free') && b.license === 'OFL-1.1')).toBe(true)
  })

  it('is the font the app loads', () => {
    const css = readFileSync(path.join(root, 'src/theme/global.css'), 'utf8')
    expect(css).toContain("url('./fonts/wholphin-icons.woff2') format('woff2')")
    expect(css).not.toContain('fa_solid_900.ttf')
  })
})
