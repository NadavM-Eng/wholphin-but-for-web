// Tests of the upload check: only JPEG, PNG, WebP and GIF pass, whatever the file is called or claims to be.
import { describe, expect, it } from 'vitest'
import { sniffFile, sniffImageType } from './imageUpload'

const bytes = (...v: number[]) => new Uint8Array([...v, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])

describe('sniffImageType', () => {
  it('knows the four allowed kinds', () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg')
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png')
    expect(sniffImageType(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))).toBe('image/gif')
    expect(sniffImageType(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe('image/webp')
  })
  it('refuses SVG, HTML and other files even when named like a picture', async () => {
    const svg = new File(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], 'a.png', { type: 'image/png' })
    expect(await sniffFile(svg)).toBeNull()
    expect(await sniffFile(new File(['<html></html>'], 'a.jpg', { type: 'image/jpeg' }))).toBeNull()
    expect(await sniffFile(new File([new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45])], 'a.webp'))).toBeNull()
  })
})
