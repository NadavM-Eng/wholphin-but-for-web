import { describe, expect, it } from 'vitest'
import { requestError } from './engine/requestErrors'
import { canRetryWithTranscoding, isUnavailable, playbackErrorDetail, requestHintFrom } from './playbackErrors'

describe('playback error screen', () => {
  it('does not repeat a detail the message already quotes', () => {
    const e = { kind: 'load-failed' as const, detail: 'Request failed with status code 404' }
    expect(playbackErrorDetail('Could not load the item: Request failed with status code 404', e)).toBeUndefined()
    expect(playbackErrorDetail('Playback failed', { kind: 'no-method', detail: 'x' })).toBe('x')
  })
  it('offers transcoding only once the item loaded and a lighter method is still allowed', () => {
    expect(canRetryWithTranscoding({ kind: 'load-failed' }, false, true, true)).toBe(false)
    expect(canRetryWithTranscoding({ kind: 'unsupported-browser' }, true, true, true)).toBe(false)
    expect(canRetryWithTranscoding({ kind: 'no-method' }, true, false, false)).toBe(false)
    expect(canRetryWithTranscoding({ kind: 'no-method' }, true, true, false)).toBe(true)
  })
  it('treats a title the server no longer has as unavailable, not as an error to retry', () => {
    expect(isUnavailable({ kind: 'unavailable' })).toBe(true)
    expect(isUnavailable({ kind: 'no-media-sources' })).toBe(true)
    expect(isUnavailable({ kind: 'playback-failed' })).toBe(false)
    expect(isUnavailable({ kind: 'timeout' })).toBe(false)
  })
  it('reads the Request content hint of the address', () => {
    expect(requestHintFrom('movie:603')).toEqual({ type: 'movie', tmdbId: 603 })
    expect(requestHintFrom('tv:1399')).toEqual({ type: 'tv', tmdbId: 1399 })
    for (const bad of [null, '', 'movie', 'person:5', 'movie:0', 'movie:-3', 'movie:12x', 'tv:1:2']) expect(requestHintFrom(bad)).toBeNull()
  })
})

describe('failed server requests of the player', () => {
  it('a missing item is unavailable, a timeout says so, the rest is a load failure', () => {
    expect(requestError({ response: { status: 404 } }).kind).toBe('unavailable')
    expect(requestError({ code: 'ECONNABORTED' }).kind).toBe('timeout')
    expect(requestError({ code: 'ETIMEDOUT' }).kind).toBe('timeout')
    expect(requestError({ response: { status: 500 } }).kind).toBe('load-failed')
    expect(requestError(new Error('Network Error'))).toEqual({ kind: 'load-failed', detail: 'Network Error' })
  })
})
