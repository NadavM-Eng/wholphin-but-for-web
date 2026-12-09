// Player backends behind one interface (spec 05 §B1.2): the engine owns a single <video>; a backend only decides
// how a URL is fed to it. native = progressive file (direct play); native-hls = Safari/iOS HLS; hlsjs = hls.js
// over MediaSource (Chromium, Firefox); eac3 = a direct-played file read by the eac3-web-player library, picture
// copied and sound decoded in the browser (browserDecode.ts decides when).
import Hls, { type ErrorData } from 'hls.js'
import type { BrowserDecodePlan } from './browserDecode'
import type { PlayerTrack } from './trackSelection'

export type BackendKind = 'native' | 'native-hls' | 'hlsjs' | 'eac3'

export interface BackendError {
  /** 'media' (decode/format), 'network', 'other' */
  type: 'media' | 'network' | 'other'
  detail: string
  /** short reason for the fallback path (debug overlay); the engine derives one from `type` when absent */
  reason?: string
}

/** What the eac3 backend reports for the debug overlay. */
export interface PipelineInfo {
  /** why the library plays this file */
  reason: BrowserDecodePlan['reason']
  /** how the chosen sound is played: copied, decoded and re-encoded as FLAC, or not yet known */
  sound: 'copy' | 'flac' | 'unsupported' | null
  /** the sound track as the library sees it, e.g. "eac3 6ch -> 2ch" */
  audio: string | null
  bytesRead: number | null
  restarts: number
  state: string
}

export interface PlayerBackend {
  readonly kind: BackendKind
  /** Starts loading `url` at `startSec`. */
  load(url: string, startSec: number): void
  /** Detaches from the element and frees resources. Leaves the element itself in place. */
  destroy(): void
  /** Audio tracks the backend can switch between in place (empty when it cannot). */
  audioTracks(): PlayerTrack[]
  selectAudioTrack(id: string): boolean
  /** Estimated bandwidth in bit/s, when known. */
  bandwidthEstimate(): number | null
  /** Library diagnostics (eac3 backend only). */
  pipeline?(): PipelineInfo | null
}

export interface BackendEvents {
  onFatal(err: BackendError): void
  /**
   * The first segment of a stream failed with an HTTP error and the player is still retrying it (about 30 s of
   * retries before it gives up). The engine checks right away whether the file is still on the server.
   */
  onStartError?(detail: string): void
}

/** Media elements with the (Safari-only) audioTracks list. */
interface AudioTrackLike {
  id: string
  enabled: boolean
}
interface AudioTrackListLike {
  length: number
  [index: number]: AudioTrackLike
}
function elementAudioTracks(video: HTMLVideoElement): AudioTrackListLike | null {
  return (video as unknown as { audioTracks?: AudioTrackListLike }).audioTracks ?? null
}

class NativeBackend implements PlayerBackend {
  readonly kind: BackendKind
  private video: HTMLVideoElement
  /** start seek waiting for metadata; removed on destroy so it cannot fire into the next stream */
  private pendingSeek: (() => void) | null = null
  constructor(video: HTMLVideoElement, kind: 'native' | 'native-hls') {
    this.video = video
    this.kind = kind
  }
  load(url: string, startSec: number) {
    this.video.src = url
    this.seekWhenReady(startSec)
    this.video.load()
  }
  private seekWhenReady(startSec: number) {
    this.clearPendingSeek()
    if (startSec <= 0) return
    const apply = () => {
      this.pendingSeek = null
      try {
        this.video.currentTime = startSec
      } catch {
        // ignored: the element refuses seeks before metadata on some engines
      }
    }
    // video.load() below resets readyState, so the seek always waits for the new stream's metadata
    this.pendingSeek = apply
    this.video.addEventListener('loadedmetadata', apply, { once: true })
  }
  private clearPendingSeek() {
    if (this.pendingSeek) this.video.removeEventListener('loadedmetadata', this.pendingSeek)
    this.pendingSeek = null
  }
  destroy() {
    this.clearPendingSeek()
    this.video.removeAttribute('src')
    try {
      this.video.load()
    } catch {
      // detached element
    }
  }
  audioTracks(): PlayerTrack[] {
    const list = elementAudioTracks(this.video)
    if (!list) return []
    const out: PlayerTrack[] = []
    for (let i = 0; i < list.length; i++) out.push({ id: list[i].id || String(i + 1), type: 'audio', external: false, supported: true })
    return out
  }
  selectAudioTrack(id: string) {
    const list = elementAudioTracks(this.video)
    if (!list) return false
    let found = false
    for (let i = 0; i < list.length; i++) {
      const match = (list[i].id || String(i + 1)) === id
      list[i].enabled = match
      found ||= match
    }
    return found
  }
  bandwidthEstimate() {
    return null
  }
}

class HlsJsBackend implements PlayerBackend {
  readonly kind = 'hlsjs' as const
  private hls: Hls
  private mediaRecoveries = 0
  private fragmentLoaded = false
  private startErrorSent = false
  constructor(video: HTMLVideoElement, events: BackendEvents) {
    this.hls = new Hls({
      // Jellyfin's transcode playlists are VOD playlists produced on demand; segments can take a while
      fragLoadingTimeOut: 60_000,
      manifestLoadingTimeOut: 30_000,
      levelLoadingTimeOut: 30_000,
      backBufferLength: 90,
      maxBufferLength: 30,
      enableWorker: true,
      lowLatencyMode: false,
      startFragPrefetch: true,
    })
    this.hls.on(Hls.Events.FRAG_LOADED, () => {
      this.fragmentLoaded = true
    })
    this.hls.on(Hls.Events.ERROR, (_e, data: ErrorData) => {
      const code = data.response?.code ?? 0
      if (!data.fatal && !this.fragmentLoaded && !this.startErrorSent && data.details === Hls.ErrorDetails.FRAG_LOAD_ERROR && code >= 400) {
        this.startErrorSent = true
        events.onStartError?.(`${data.details} HTTP ${code}`)
      }
      if (!data.fatal) return
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && this.mediaRecoveries < 1) {
        this.mediaRecoveries++
        this.hls.recoverMediaError()
        return
      }
      events.onFatal({
        type: data.type === Hls.ErrorTypes.NETWORK_ERROR ? 'network' : data.type === Hls.ErrorTypes.MEDIA_ERROR ? 'media' : 'other',
        detail: `${data.type}/${data.details}${data.response?.code ? ` HTTP ${data.response.code}` : ''}`,
      })
    })
    this.hls.attachMedia(video)
  }
  load(url: string, startSec: number) {
    this.hls.config.startPosition = startSec > 0 ? startSec : -1
    this.hls.loadSource(url)
  }
  destroy() {
    this.hls.destroy()
  }
  audioTracks(): PlayerTrack[] {
    return this.hls.audioTracks.map((t) => ({ id: String(t.id), type: 'audio' as const, external: false, supported: true }))
  }
  selectAudioTrack(id: string) {
    const idx = this.hls.audioTracks.findIndex((t) => String(t.id) === id)
    if (idx < 0) return false
    this.hls.audioTrack = idx
    return true
  }
  bandwidthEstimate() {
    const b = this.hls.bandwidthEstimate
    return Number.isFinite(b) && b > 0 ? b : null
  }
}

type Eac3Module = typeof import('eac3-web-player')
type Eac3PlayerInstance = InstanceType<Eac3Module['Eac3Player']>

/**
 * A direct-play file through the eac3-web-player library. The library is loaded only when a file needs it. Any
 * error it reports goes to the engine's fallback ladder (direct play off, the server's path), never retried here.
 */
class Eac3Backend implements PlayerBackend {
  readonly kind = 'eac3' as const
  private video: HTMLVideoElement
  private plan: BrowserDecodePlan
  private events: BackendEvents
  private player: Eac3PlayerInstance | null = null
  private destroyed = false
  constructor(video: HTMLVideoElement, plan: BrowserDecodePlan, events: BackendEvents) {
    this.video = video
    this.plan = plan
    this.events = events
  }
  load(url: string, startSec: number) {
    import('eac3-web-player')
      .then(({ Eac3Player }) => {
        if (this.destroyed) return
        const player = new Eac3Player(this.video, url, { audioTrack: this.plan.audioTrack, startTime: Math.max(0, startSec) })
        this.player = player
        player.addEventListener('error', (e) => {
          const err = (e as CustomEvent<{ kind: string; message: string }>).detail
          this.fail(err.kind, err.message)
        })
        player.ready
          .then(() => {
            // the server's stream indexes map onto the library's tracks by position: the lists must match
            if (!this.destroyed && player.audioTracks.length !== this.plan.audioCount) {
              this.fail('tracks', `the file has ${player.audioTracks.length} audio tracks, the server lists ${this.plan.audioCount}`)
            }
          })
          .catch(() => undefined) // reported through the 'error' event
      })
      .catch((err: unknown) => this.fail('load', `could not load the decoder library: ${err instanceof Error ? err.message : String(err)}`))
  }
  private fail(kind: string, message: string) {
    if (this.destroyed) return
    this.player?.destroy()
    this.player = null
    this.events.onFatal({ type: kind === 'network' ? 'network' : 'media', reason: `eac3-${kind}`, detail: message })
  }
  destroy() {
    this.destroyed = true
    this.player?.destroy()
    this.player = null
  }
  audioTracks(): PlayerTrack[] {
    return (this.player?.audioTracks ?? []).map((t) => ({ id: String(t.index), type: 'audio' as const, external: false, supported: t.path !== 'unsupported' }))
  }
  selectAudioTrack(id: string) {
    const p = this.player
    const index = Number(id)
    const track = p?.audioTracks[index]
    if (!p || !track || track.path === 'unsupported' || p.state !== 'ready') return false
    if (p.audioTrack !== index) p.setAudioTrack(index).catch((err: unknown) => this.fail('audio-switch', err instanceof Error ? err.message : String(err)))
    return true
  }
  bandwidthEstimate() {
    return null
  }
  pipeline(): PipelineInfo {
    const p = this.player
    const t = p?.audioTracks[p.audioTrack]
    const s = p?.stats()
    return {
      reason: this.plan.reason,
      sound: t?.path ?? null,
      audio: t ? `${t.codec} ${t.channels}ch${t.outputChannels !== t.channels ? ` -> ${t.outputChannels}ch` : ''}` : null,
      bytesRead: s?.bytesRead ?? null,
      restarts: Math.max(0, s?.restarts ?? 0),
      state: p?.state ?? 'loading',
    }
  }
}

/** True when hls.js can run here (MSE present). */
export function hlsJsSupported(): boolean {
  return Hls.isSupported()
}

/**
 * Apple's WebKit: its native HLS player handles HDR/Dolby Vision, AirPlay and fullscreen on iOS better than MSE,
 * so it is preferred there even when hls.js could run (the one place the engine looks at the browser vendor).
 */
function prefersNativeHls(): boolean {
  return typeof navigator !== 'undefined' && navigator.vendor === 'Apple Computer, Inc.'
}

/**
 * Backend for a stream: progressive -> the library when the file needs it (a browser-decode plan), else native;
 * HLS -> native on Apple WebKit, else hls.js, else native HLS.
 */
export function createBackend(video: HTMLVideoElement, hls: boolean, nativeHls: boolean, events: BackendEvents, decode: BrowserDecodePlan | null = null): PlayerBackend {
  if (!hls && decode) return new Eac3Backend(video, decode, events)
  if (!hls) return new NativeBackend(video, 'native')
  if (nativeHls && prefersNativeHls()) return new NativeBackend(video, 'native-hls')
  if (hlsJsSupported()) return new HlsJsBackend(video, events)
  if (nativeHls) return new NativeBackend(video, 'native-hls')
  throw new Error('HLS playback is not supported in this browser')
}
