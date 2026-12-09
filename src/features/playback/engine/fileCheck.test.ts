// Unit tests of the "is the file still on the server" check: what each answer means and which sources it applies to.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canCheckFile, checkFile, fileStateOf } from './fileCheck'

afterEach(() => vi.unstubAllGlobals())

describe('file check', () => {
  it('reads only 404/410 as a missing file and 200/206 as present', () => {
    expect(fileStateOf(404)).toBe('missing')
    expect(fileStateOf(410)).toBe('missing')
    expect(fileStateOf(206)).toBe('present')
    expect(fileStateOf(200)).toBe('present')
    for (const s of [401, 403, 500, 503]) expect(fileStateOf(s)).toBe('unknown')
  })
  it('checks only files on the server itself', () => {
    expect(canCheckFile({ Id: 'a', Protocol: 'File' })).toBe(true)
    expect(canCheckFile({ Id: 'a' })).toBe(true)
    expect(canCheckFile({ Id: 'a', Protocol: 'Http', IsRemote: true })).toBe(false)
    expect(canCheckFile({ Id: 'a', Protocol: 'File', LiveStreamId: 'x' })).toBe(false)
    expect(canCheckFile(null)).toBe(false)
  })
  it('asks for one byte of the file itself and reads the answer', async () => {
    const fetch = vi.fn(async () => new Response('Error processing request.', { status: 404 }))
    vi.stubGlobal('fetch', fetch)
    expect(await checkFile('http://srv', 'tok', 'item1', { Id: 'src1', Protocol: 'File' })).toBe('missing')
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/Videos/item1/stream?static=true&mediaSourceId=src1')
    expect(new Headers(init.headers).get('Range')).toBe('bytes=0-0')
  })
  it('a failed request says nothing about the file', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))))
    expect(await checkFile('http://srv', 'tok', 'item1', { Id: 'src1' })).toBe('unknown')
  })
})
