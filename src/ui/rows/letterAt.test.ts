import { describe, expect, it } from 'vitest'
import { letterAtY, letterByShare, letterRects } from './letterAt'

/** A picker box whose letters stand 15px apart from y = 100 (14px buttons, 1px gaps). */
function box(letters: string) {
  const el = document.createElement('div')
  Array.from(letters).forEach((l, i) => {
    const b = document.createElement('button')
    b.dataset.letter = l
    const top = 100 + i * 15
    b.getBoundingClientRect = () => ({ top, bottom: top + 14, left: 0, right: 14, width: 14, height: 14, x: 0, y: top, toJSON: () => null })
    el.appendChild(b)
  })
  return el
}

describe('letterAtY (sliding a finger along the letter column)', () => {
  it('is the letter under the finger', () => {
    const b = box('#ABC')
    expect(letterAtY(b, 100)).toBe('#')
    expect(letterAtY(b, 120)).toBe('A')
    expect(letterAtY(b, 149)).toBe('C')
  })

  it('takes the nearest letter in a gap and beyond either end', () => {
    const b = box('#ABC')
    expect(letterAtY(b, 114.4)).toBe('#')
    expect(letterAtY(b, 114.6)).toBe('A')
    expect(letterAtY(b, 20)).toBe('#')
    expect(letterAtY(b, 900)).toBe('C')
  })

  it('is null for an empty column', () => {
    expect(letterAtY(document.createElement('div'), 10)).toBeNull()
  })
})

describe('letterByShare (a column taller than its box: the visible height stands for the whole alphabet)', () => {
  const rects = letterRects(box('#ABCDEFGHIJKLMNOPQRSTUVWXYZ'))
  it('the top of the box is the first letter and the bottom the last', () => {
    expect(letterByShare(rects, 0)).toBe('#')
    expect(letterByShare(rects, 0.999)).toBe('Z')
    expect(letterByShare(rects, 1.2)).toBe('Z')
    expect(letterByShare(rects, -0.1)).toBe('#')
  })
  it('the middle of the box is the middle of the alphabet', () => {
    expect(letterByShare(rects, 0.5)).toBe('M')
  })
  it('is null for an empty column', () => {
    expect(letterByShare([], 0.5)).toBeNull()
  })
})
