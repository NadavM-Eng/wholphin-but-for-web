import type { MediaSourceInfo, MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { browserDecodePlan } from './browserDecode'
import { emptyCapabilities, type Capabilities } from './capabilities'

/** Desktop Chromium: plays Matroska, decodes no AC-3, cannot switch a file's audio tracks; the library runs. */
function chromium(): Capabilities {
  const c = emptyCapabilities()
  c.mse = true
  c.browserDecode = true
  c.containers = { mp4: true, webm: true, mov: false, mkv: true }
  c.matroska.audio.aac = true
  return c
}

const audio = (Index: number, Codec: string, extra: Partial<MediaStream> = {}): MediaStream => ({ Type: 'Audio', Index, Codec, ...extra })
const source = (Container: string, streams: MediaStream[], extra: Partial<MediaSourceInfo> = {}): MediaSourceInfo => ({
  Container,
  MediaStreams: [{ Type: 'Video', Index: 0, Codec: 'h264' }, ...streams, { Type: 'Subtitle', Index: 9, Codec: 'subrip' }],
  ...extra,
})

describe('browserDecodePlan', () => {
  it('AC-3 or E-AC-3 sound the element cannot decode goes through the library', () => {
    expect(browserDecodePlan(source('mkv', [audio(1, 'eac3')]), 1, chromium(), true)).toEqual({ audioTrack: 0, audioCount: 1, reason: 'audio-codec' })
    expect(browserDecodePlan(source('mov,mp4,m4a,3gp,3g2,mj2', [audio(1, 'ac3')]), 1, chromium(), true)?.reason).toBe('audio-codec')
  })

  it('a file the element plays as asked stays with the element', () => {
    expect(browserDecodePlan(source('mkv', [audio(1, 'aac'), audio(2, 'eac3')]), 1, chromium(), true)).toBeNull()
    // a browser with its own AC-3 decoder (Edge with the system codec, Safari)
    const edge = chromium()
    edge.matroska.audio.eac3 = true
    expect(browserDecodePlan(source('mkv', [audio(1, 'eac3')]), 1, edge, true)).toBeNull()
  })

  it('a second audio track needs the library unless the element switches tracks itself', () => {
    const s = source('mkv', [audio(1, 'aac'), audio(2, 'aac')])
    expect(browserDecodePlan(s, 2, chromium(), true)).toEqual({ audioTrack: 1, audioCount: 2, reason: 'secondary-audio' })
    const safari = chromium()
    safari.audioTrackSelection = true
    expect(browserDecodePlan(s, 2, safari, true)).toBeNull()
  })

  it('Matroska the element cannot open goes through the library whatever the sound', () => {
    const c = chromium()
    c.containers.mkv = false
    expect(browserDecodePlan(source('mkv', [audio(1, 'aac')]), 1, c, true)?.reason).toBe('container')
    expect(browserDecodePlan(source('mkv', []), null, c, true)?.reason).toBe('container')
  })

  it('positions count only the file\'s own audio tracks, in file order; no index means the default track', () => {
    const s = source('mkv', [audio(3, 'eac3'), audio(1, 'aac'), audio(7, 'aac', { IsExternal: true })], { DefaultAudioStreamIndex: 3 })
    expect(browserDecodePlan(s, null, chromium(), true)).toEqual({ audioTrack: 1, audioCount: 2, reason: 'audio-codec' })
    // an external audio file is not in the file
    expect(browserDecodePlan(s, 7, chromium(), true)).toBeNull()
  })

  it('never for remote or live sources, other containers, the preference off, or a browser the library cannot run in', () => {
    const s = source('mkv', [audio(1, 'eac3')])
    expect(browserDecodePlan({ ...s, IsRemote: true }, 1, chromium(), true)).toBeNull()
    expect(browserDecodePlan({ ...s, LiveStreamId: 'x' }, 1, chromium(), true)).toBeNull()
    expect(browserDecodePlan(source('ts', [audio(1, 'eac3')]), 1, chromium(), true)).toBeNull()
    expect(browserDecodePlan(s, 1, chromium(), false)).toBeNull()
    const none = chromium()
    none.browserDecode = false
    expect(browserDecodePlan(s, 1, none, true)).toBeNull()
    expect(browserDecodePlan(s, 1, null, true)).toBeNull()
  })
})
