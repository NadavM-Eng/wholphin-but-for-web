// `VoiceInputManager` (W/ui/components/VoiceInputManager.kt) on top of the Web Speech API
// (`SpeechRecognition`, prefixed `webkitSpeechRecognition` in Chromium and Safari), with an on-device fallback
// (Whisper, onDeviceRecognition.ts) where the browser has no working recognizer (Brave, Firefox).
// States: idle -> [offer -> loading ->] starting -> listening -> processing -> result | error. An 8 s timer runs from
// the moment audio capture starts; when it fires a non-blank partial transcript becomes the result.

export type VoiceState =
  | { kind: 'idle' }
  /** Asking before the on-device model's first download. */
  | { kind: 'offer'; downloadMb: number; serviceFailed: boolean }
  /** On-device model downloading (fraction 0..1) or starting (null). */
  | { kind: 'loading'; progress: number | null }
  | { kind: 'starting' }
  | { kind: 'listening' }
  | { kind: 'processing' }
  | { kind: 'result'; text: string }
  | { kind: 'error'; messageKey: string; retryable: boolean }

export type RecognitionResultEvent = { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }

/** The subset of the Web Speech API used here (not in TypeScript's DOM lib). */
export interface RecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onstart: (() => void) | null
  onaudiostart: (() => void) | null
  onspeechend: (() => void) | null
  onresult: ((e: RecognitionResultEvent) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
export type RecognitionCtor = new () => RecognitionLike

/** The on-device recognizer (onDeviceRecognition.ts): a model to load once, then recognizers over the microphone. */
export interface OnDeviceEngine {
  /** Approximate first download, for the question before it. */
  readonly downloadMb: number
  /** Loads the model, downloading it the first time; progress 0..1, or null while it starts. */
  prepare(onProgress: (fraction: number | null) => void): Promise<void>
  create(): RecognitionLike
}

export const LISTENING_TIMEOUT_MS = 8000
/** No start event by then (a recognizer that never answers): give up. Long enough for a permission prompt. */
export const STARTING_TIMEOUT_MS = 20000
/** From the end of speech to the transcript (the on-device model needs a few seconds on a slow machine). */
export const PROCESSING_TIMEOUT_MS = 30000

/** The browser's recognizer, or null when there is none. */
export function speechRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/**
 * Brave has `SpeechRecognition` but no speech service behind it: every start ends in a `network` error about half a
 * second later (seen in Brave 158). Recognized by `navigator.brave`, which only Brave defines.
 */
export function browserRecognizerBroken(): boolean {
  return typeof navigator !== 'undefined' && typeof (navigator as { brave?: unknown }).brave === 'object'
}

export type ErrorInfo = {
  messageKey: string
  retryable: boolean
  /** The browser's speech service is missing or refuses: the on-device recognizer can stand in. */
  serviceFailed?: boolean
}

/**
 * Web Speech `error` codes (and the on-device recognizer's own) -> messages / retryability (upstream:
 * ERROR_TO_RESOURCE_MAP, RETRYABLE_ERRORS). `network` while the browser is online means the browser's speech service
 * is unreachable (Brave, Chromium builds without Google's service), not a dropped connection.
 */
export function mapRecognitionError(code: string, online = true): ErrorInfo {
  switch (code) {
    case 'no-speech':
      return { messageKey: 'voice_error_speech_timeout', retryable: true }
    case 'audio-capture':
      return { messageKey: 'web_voice_error_no_microphone', retryable: true }
    case 'audio-busy':
      return { messageKey: 'voice_error_audio', retryable: true }
    case 'not-allowed':
      return { messageKey: 'web_voice_error_permission_blocked', retryable: true }
    case 'service-not-allowed':
      return { messageKey: 'web_voice_error_service', retryable: false, serviceFailed: true }
    case 'network':
      return online ? { messageKey: 'web_voice_error_service', retryable: false, serviceFailed: true } : { messageKey: 'voice_error_network', retryable: true }
    case 'language-not-supported':
      return { messageKey: 'web_voice_error_language', retryable: false, serviceFailed: true }
    case 'model-failed':
      return online ? { messageKey: 'web_voice_error_model', retryable: true } : { messageKey: 'voice_error_network', retryable: true }
    case 'bad-grammar':
      return { messageKey: 'voice_error_client', retryable: false }
    default:
      return { messageKey: 'voice_error_unknown', retryable: false }
  }
}

export type Engine = 'native' | 'on-device'

/**
 * Which recognizer a press of the microphone uses: the browser's own unless it is known not to work here or the
 * viewer chose the on-device one after it failed; null hides the button (nothing can work: Firefox without
 * WebAssembly, an insecure page).
 */
export function pickEngine(o: { native: boolean; onDevice: boolean; nativeBroken: boolean; preferOnDevice: boolean }): Engine | null {
  if (o.native && !o.nativeBroken && !(o.preferOnDevice && o.onDevice)) return 'native'
  if (o.onDevice) return 'on-device'
  return null
}

/** Remembers, per browser, that the viewer took the on-device recognizer (its model is then in the browser's cache). */
export const ON_DEVICE_CHOICE_KEY = 'wholphin.voice.onDevice.v1'

type Store = Pick<Storage, 'getItem' | 'setItem'>

export type VoiceInputOptions = {
  native: RecognitionCtor | null
  onDevice?: OnDeviceEngine | null
  /** The browser recognizer's language tag (voiceLang.ts speechLang: he-IL). */
  lang: () => string
  isOnline?: () => boolean
  nativeBroken?: boolean
  /** No microphone without a secure page (https or localhost). */
  secure?: boolean
  store?: Store | null
}

type Listener = () => void

function defaultStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export class VoiceInput {
  private readonly native: RecognitionCtor | null
  private readonly onDevice: OnDeviceEngine | null
  private readonly lang: () => string
  private readonly isOnline: () => boolean
  private readonly nativeBroken: boolean
  private readonly secure: boolean
  private readonly store: Store | null
  private rec: RecognitionLike | null = null
  private generation = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private listeners = new Set<Listener>()
  state: VoiceState = { kind: 'idle' }
  partial = ''

  constructor(o: VoiceInputOptions) {
    this.native = o.native
    this.onDevice = o.onDevice ?? null
    this.lang = o.lang
    this.isOnline = o.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine))
    this.nativeBroken = o.nativeBroken ?? false
    this.secure = o.secure ?? true
    this.store = o.store === undefined ? defaultStore() : o.store
  }

  private get preferOnDevice(): boolean {
    try {
      return this.store?.getItem(ON_DEVICE_CHOICE_KEY) === '1'
    } catch {
      return false
    }
  }

  /** The recognizer the next press uses, or null when none can work here. */
  get engine(): Engine | null {
    if (!this.secure) return null
    return pickEngine({ native: this.native != null, onDevice: this.onDevice != null, nativeBroken: this.nativeBroken, preferOnDevice: this.preferOnDevice })
  }

  get available(): boolean {
    return this.engine != null
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l)
    return () => {
      this.listeners.delete(l)
    }
  }

  private set(state: VoiceState, partial = this.partial) {
    this.state = state
    this.partial = partial
    this.listeners.forEach((l) => l())
  }

  private cancelTimeout() {
    if (this.timer != null) clearTimeout(this.timer)
    this.timer = null
  }

  private destroy() {
    this.generation++
    const rec = this.rec
    this.rec = null
    if (rec) {
      rec.onstart = rec.onaudiostart = rec.onspeechend = rec.onend = null
      rec.onresult = null
      rec.onerror = null
      try {
        rec.abort()
      } catch {
        // already stopped
      }
    }
  }

  private get busy(): boolean {
    const k = this.state.kind
    return k === 'starting' || k === 'listening' || k === 'loading' || k === 'processing'
  }

  start() {
    const engine = this.engine
    if (!engine || this.busy) return
    this.destroy()
    this.cancelTimeout()
    if (engine === 'on-device') this.startOnDevice(false, false)
    else this.startNative()
  }

  /** The viewer agreed to the on-device model's download (the offer's button). */
  acceptOnDevice() {
    if (!this.onDevice || this.busy) return
    try {
      this.store?.setItem(ON_DEVICE_CHOICE_KEY, '1')
    } catch {
      // storage unavailable: asks again next time
    }
    this.destroy()
    this.cancelTimeout()
    this.startOnDevice(true, false)
  }

  private startNative() {
    const ctor = this.native
    if (!ctor) return
    if (!this.isOnline()) {
      this.set({ kind: 'error', messageKey: 'voice_error_network', retryable: true }, '')
      return
    }
    const rec = new ctor()
    rec.lang = this.lang()
    rec.continuous = false
    rec.interimResults = true
    rec.maxAlternatives = 1
    this.run(rec, 'native')
  }

  private startOnDevice(accepted: boolean, serviceFailed: boolean) {
    const engine = this.onDevice
    if (!engine) return
    if (!accepted && !this.preferOnDevice) {
      this.set({ kind: 'offer', downloadMb: engine.downloadMb, serviceFailed }, '')
      return
    }
    this.set({ kind: 'loading', progress: null }, '')
    const gen = this.generation
    engine.prepare((p) => {
      if (gen === this.generation && this.state.kind === 'loading' && p !== this.state.progress) this.set({ kind: 'loading', progress: p })
    }).then(
      () => {
        if (gen !== this.generation || this.state.kind !== 'loading') return
        this.run(engine.create(), 'on-device')
      },
      () => {
        if (gen !== this.generation || this.state.kind !== 'loading') return
        this.set({ kind: 'error', ...mapRecognitionError('model-failed', this.isOnline()) }, '')
      },
    )
  }

  /** Drives one recognizer, the browser's or the on-device one, through the states. */
  private run(rec: RecognitionLike, engine: Engine) {
    this.set({ kind: 'starting' }, '')
    const gen = this.generation
    const valid = () => gen === this.generation
    this.rec = rec
    this.startTimer(gen, STARTING_TIMEOUT_MS, 'starting', () => this.fail({ messageKey: 'voice_error_start_failed', retryable: true }))
    const listening = () => {
      if (!valid() || this.state.kind !== 'starting') return
      this.set({ kind: 'listening' })
      this.startListeningTimeout(gen)
    }
    rec.onstart = listening
    rec.onaudiostart = listening
    rec.onspeechend = () => {
      if (!valid()) return
      if (this.state.kind === 'listening' || this.state.kind === 'starting') {
        this.set({ kind: 'processing' })
        this.startTimer(gen, PROCESSING_TIMEOUT_MS, 'processing', () => this.fail({ messageKey: 'voice_error_timeout', retryable: true }))
      }
    }
    rec.onresult = (e) => {
      if (!valid()) return
      let text = ''
      let final = false
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]
        text += r[0]?.transcript ?? ''
        if (r.isFinal) final = true
      }
      if (final) {
        this.cancelTimeout()
        this.destroy()
        this.set(text.trim() ? { kind: 'result', text: text.trim() } : { kind: 'error', messageKey: 'voice_error_no_match', retryable: true }, '')
      } else {
        this.set(this.state, text)
      }
    }
    rec.onerror = (e) => {
      if (!valid() || e.error === 'aborted') return
      const m = mapRecognitionError(e.error, this.isOnline())
      // the browser's service is missing or refuses (Brave, a Chromium without Google's service): offer the
      // on-device recognizer instead of an error that a retry cannot fix
      if (m.serviceFailed && engine === 'native' && this.onDevice) {
        this.cancelTimeout()
        this.destroy()
        this.startOnDevice(false, true)
        return
      }
      this.fail(m)
    }
    rec.onend = () => {
      if (!valid()) return
      // ended without a final result (Chromium does this after a silent pause)
      const partial = this.partial.trim()
      this.cancelTimeout()
      this.destroy()
      this.set(partial ? { kind: 'result', text: partial } : { kind: 'error', messageKey: 'voice_error_no_match', retryable: true }, '')
    }
    try {
      rec.start()
    } catch {
      this.fail({ messageKey: 'voice_error_start_failed', retryable: true })
    }
  }

  private fail(m: ErrorInfo) {
    this.cancelTimeout()
    this.destroy()
    this.set({ kind: 'error', messageKey: m.messageKey, retryable: m.retryable }, '')
  }

  private startTimer(gen: number, ms: number, kind: VoiceState['kind'], onTimeout: () => void) {
    this.cancelTimeout()
    this.timer = setTimeout(() => {
      this.timer = null
      if (gen === this.generation && this.state.kind === kind) onTimeout()
    }, ms)
  }

  private startListeningTimeout(gen: number) {
    this.startTimer(gen, LISTENING_TIMEOUT_MS, 'listening', () => {
      const partial = this.partial.trim()
      this.destroy()
      this.set(partial ? { kind: 'result', text: partial } : { kind: 'error', messageKey: 'voice_error_timeout', retryable: true }, '')
    })
  }

  /** Stop or dismiss: back to idle. */
  stop() {
    this.cancelTimeout()
    this.destroy()
    if (this.state.kind !== 'idle' || this.partial) this.set({ kind: 'idle' }, '')
  }

  /** The page consumed a result / the error was shown long enough. */
  acknowledge() {
    if (this.state.kind === 'result' || this.state.kind === 'error') this.set({ kind: 'idle' }, '')
  }
}
