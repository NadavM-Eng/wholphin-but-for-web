// Tests of the picture helpers: kinds offered per title, grouping and moving.
import { describe, expect, it } from 'vitest'
import { imageTypesFor, imagesOfType, keepsOrder, movedIndex, sizeLabel } from './imageModel'

describe('image model', () => {
  it('offers a kind per title and adds kinds already present', () => {
    expect(imageTypesFor('Person', [])).toEqual(['Primary'])
    expect(imageTypesFor('Person', [{ ImageType: 'Backdrop' }])).toEqual(['Primary', 'Backdrop'])
    expect(imageTypesFor('Movie', [])).toContain('Screenshot')
  })
  it('orders backdrops by index and keeps order only where it matters', () => {
    const infos = [{ ImageType: 'Backdrop' as const, ImageIndex: 1 }, { ImageType: 'Primary' as const, ImageIndex: 0 }, { ImageType: 'Backdrop' as const, ImageIndex: 0 }]
    expect(imagesOfType(infos, 'Backdrop').map((i) => i.ImageIndex)).toEqual([0, 1])
    expect(keepsOrder('Backdrop')).toBe(true)
    expect(keepsOrder('Logo')).toBe(false)
  })
  it('stops moving at the ends', () => {
    expect(movedIndex(0, -1, 3)).toBeNull()
    expect(movedIndex(0, 1, 3)).toBe(1)
    expect(movedIndex(2, 1, 3)).toBeNull()
  })
  it('writes sizes', () => {
    expect(sizeLabel(2048)).toBe('2 KB')
    expect(sizeLabel(3 * 1024 * 1024)).toBe('3.0 MB')
    expect(sizeLabel(0)).toBe('')
  })
})
