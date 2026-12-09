// When a direct-played file goes through the eac3-web-player library (sound decoded in the browser) instead of the
// plain <video> element: Matroska the element cannot open, AC-3 / E-AC-3 sound it cannot decode, or an audio track
// other than the first where the element cannot switch tracks. Pure: unit-tested.
import type { MediaSourceInfo, MediaStream } from '@jellyfin/sdk/lib/generated-client/models'
import type { Capabilities } from './capabilities'

/** What the library backend needs to open the file on the chosen track. */
export interface BrowserDecodePlan {
  /** position of the chosen track among the file's own (embedded) audio tracks, in file order */
  audioTrack: number
  /** embedded audio tracks the server lists: the library must find the same number, or the indexes cannot be trusted */
  audioCount: number
  /** why the library is used (debug overlay) */
  reason: 'container' | 'audio-codec' | 'secondary-audio'
}

const SOFT_AUDIO = new Set(['ac3', 'eac3'])

function containerKind(container: string | null | undefined): 'mkv' | 'mp4' | 'webm' | null {
  const parts = (container ?? '').toLowerCase().split(',')
  if (parts.some((p) => p === 'mkv' || p === 'matroska')) return 'mkv'
  if (parts.some((p) => p === 'webm')) return 'webm'
  if (parts.some((p) => p === 'mp4' || p === 'm4v' || p === 'mov')) return 'mp4'
  return null
}

/** Embedded audio streams in file order (the order the library lists them in). */
export function embeddedAudio(source: MediaSourceInfo): MediaStream[] {
  return (source.MediaStreams ?? []).filter((s) => s.Type === 'Audio' && !s.IsExternal).sort((a, b) => (a.Index ?? 0) - (b.Index ?? 0))
}

/**
 * The plan for a direct-play answer, or null when the element plays the file itself (or the library cannot help:
 * remote and live sources, HLS, other containers, the preference off, a browser the library cannot run in).
 */
export function browserDecodePlan(source: MediaSourceInfo, audioIndex: number | null | undefined, caps: Capabilities | null, enabled: boolean): BrowserDecodePlan | null {
  if (!enabled || !caps?.browserDecode) return null
  // a remote path is read cross-origin from somewhere else, a live stream keeps growing: both stay with the element
  if (source.IsRemote || source.LiveStreamId) return null
  const kind = containerKind(source.Container)
  if (!kind) return null
  const audio = embeddedAudio(source)
  const wanted = audioIndex != null && audioIndex >= 0 ? audioIndex : (source.DefaultAudioStreamIndex ?? null)
  const found = audio.findIndex((s) => s.Index === wanted)
  // a track that is not in the file (an external audio file) is not the library's to play
  if (wanted != null && found < 0 && audio.length > 0) return null
  const pos = Math.max(0, found)
  const chosen = audio[pos]
  const plan = (reason: BrowserDecodePlan['reason']): BrowserDecodePlan => ({ audioTrack: pos, audioCount: audio.length, reason })
  if (kind === 'mkv' && !caps.containers.mkv) return plan('container')
  if (!chosen) return null
  const codec = (chosen.Codec ?? '').toLowerCase()
  if (SOFT_AUDIO.has(codec)) {
    const native = kind === 'mkv' ? caps.matroska.audio[codec as 'ac3' | 'eac3'] : kind === 'mp4' ? caps.audio[codec as 'ac3' | 'eac3'].file : false
    if (!native) return plan('audio-codec')
  }
  // the element plays a file's first audio track only, unless it has the audioTracks API (Safari)
  if (pos > 0 && !caps.audioTrackSelection) return plan('secondary-audio')
  return null
}
