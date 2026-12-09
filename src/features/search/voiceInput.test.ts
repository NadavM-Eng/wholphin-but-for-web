import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LISTENING_TIMEOUT_MS,
  mapRecognitionError,
  ON_DEVICE_CHOICE_KEY,
  pickEngine,
  PROCESSING_TIMEOUT_MS,
  STARTING_TIMEOUT_MS,
  VoiceInput,
  type OnDeviceEngine,
  type RecognitionLike,
  type VoiceInputOptions,
} from './voiceInput'

class FakeRecognition implements RecognitionLike {
  static last: FakeRecognition | null = null
  lang = ''
  continuous = true
  interimResults = false
  maxAlternatives = 0
  onstart: (() => void) | null = null
  onaudiostart: (() => void) | null = null
  onspeechend: (() => void) | null = null
  onresult: RecognitionLike['onresult'] = null
  onerror: RecognitionLike['onerror'] = null
  onend: (() => void) | null = null
  aborted = false
  constructor() {
    FakeRecognition.last = this
  }
  start() {}
  stop() {}
  abort() {
    this.aborted = true
  }
  emitResult(text: string, isFinal: boolean) {
    const alt = Object.assign([{ transcript: text }], { isFinal })
    this.onresult?.({ resultIndex: 0, results: [alt] })
  }
}

const rec = () => FakeRecognition.last!

function memoryStore(): Pick<Storage, 'getItem' | 'setItem'> & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

/** An on-device engine whose model load the test resolves; its recognizers are FakeRecognitions. */
function fakeOnDevice() {
  let resolve: () => void = () => {}
  let reject: (e: Error) => void = () => {}
  let progress: (p: number | null) => void = () => {}
  const engine: OnDeviceEngine & { prepared: number } = {
    downloadMb: 90,
    prepared: 0,
    prepare(onProgress) {
      engine.prepared++
      progress = onProgress
      return new Promise<void>((res, rej) => {
        resolve = res
        reject = rej
      })
    },
    create: () => new FakeRecognition(),
  }
  return { engine, resolve: () => resolve(), reject: (e: Error) => reject(e), progress: (p: number | null) => progress(p) }
}

describe('VoiceInput', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    FakeRecognition.last = null
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const make = (o: Partial<VoiceInputOptions> = {}) => new VoiceInput({ native: FakeRecognition, lang: () => 'he-IL', isOnline: () => true, store: memoryStore(), ...o })

  it('is unavailable without any recognizer, or on an insecure page', () => {
    expect(make({ native: null }).available).toBe(false)
    expect(make({ secure: false }).available).toBe(false)
    expect(make({ native: null, onDevice: fakeOnDevice().engine, secure: false }).available).toBe(false)
  })

  it('goes starting -> listening -> result with the final transcript, in the recognizer language', () => {
    const v = make()
    v.start()
    expect(v.state.kind).toBe('starting')
    expect(rec().lang).toBe('he-IL')
    expect(rec().interimResults).toBe(true)
    rec().onstart?.()
    expect(v.state.kind).toBe('listening')
    rec().emitResult('big buck', false)
    expect(v.partial).toBe('big buck')
    rec().emitResult('big buck bunny', true)
    expect(v.state).toEqual({ kind: 'result', text: 'big buck bunny' })
    v.acknowledge()
    expect(v.state.kind).toBe('idle')
  })

  it('ignores start while busy', () => {
    const v = make()
    v.start()
    const first = rec()
    v.start()
    expect(rec()).toBe(first)
  })

  it('times out after 8 s: a partial becomes the result, else a retryable error', () => {
    const v = make()
    v.start()
    rec().onaudiostart?.()
    rec().emitResult('hello', false)
    vi.advanceTimersByTime(LISTENING_TIMEOUT_MS)
    expect(v.state).toEqual({ kind: 'result', text: 'hello' })

    const w = make()
    w.start()
    rec().onstart?.()
    vi.advanceTimersByTime(LISTENING_TIMEOUT_MS)
    expect(w.state).toEqual({ kind: 'error', messageKey: 'voice_error_timeout', retryable: true })
  })

  it('gives up on a recognizer that never starts, or never answers after speech', () => {
    const v = make()
    v.start()
    const r = rec()
    vi.advanceTimersByTime(STARTING_TIMEOUT_MS)
    expect(v.state).toEqual({ kind: 'error', messageKey: 'voice_error_start_failed', retryable: true })
    expect(r.aborted).toBe(true)

    const w = make()
    w.start()
    rec().onstart?.()
    rec().onspeechend?.()
    expect(w.state.kind).toBe('processing')
    vi.advanceTimersByTime(LISTENING_TIMEOUT_MS)
    expect(w.state.kind).toBe('processing')
    vi.advanceTimersByTime(PROCESSING_TIMEOUT_MS)
    expect(w.state).toEqual({ kind: 'error', messageKey: 'voice_error_timeout', retryable: true })
  })

  it('maps errors and ignores callbacks of a stopped recognizer', () => {
    const v = make()
    v.start()
    const r = rec()
    r.onerror?.({ error: 'not-allowed' })
    expect(v.state).toEqual({ kind: 'error', messageKey: 'web_voice_error_permission_blocked', retryable: true })
    v.stop()
    expect(v.state.kind).toBe('idle')
    r.onresult?.({ resultIndex: 0, results: [] })
    expect(v.state.kind).toBe('idle')
  })

  it('reports a network error when offline', () => {
    const v = make({ isOnline: () => false })
    v.start()
    expect(v.state).toEqual({ kind: 'error', messageKey: 'voice_error_network', retryable: true })
  })

  it('treats an end without a result as no match', () => {
    const v = make()
    v.start()
    rec().onstart?.()
    rec().onend?.()
    expect(v.state).toEqual({ kind: 'error', messageKey: 'voice_error_no_match', retryable: true })
  })

  it("explains a missing speech service when there is nothing to fall back on", () => {
    const v = make()
    v.start()
    rec().onerror?.({ error: 'network' })
    expect(v.state).toEqual({ kind: 'error', messageKey: 'web_voice_error_service', retryable: false })
  })

  it("offers the on-device recognizer when the browser's service fails (Chromium without Google's service)", () => {
    const od = fakeOnDevice()
    const v = make({ onDevice: od.engine })
    expect(v.engine).toBe('native')
    v.start()
    rec().onaudiostart?.()
    rec().onerror?.({ error: 'network' })
    expect(v.state).toEqual({ kind: 'offer', downloadMb: 90, serviceFailed: true })
    expect(od.engine.prepared).toBe(0)
    // Cancel: the next press tries the browser's recognizer again
    v.stop()
    v.start()
    expect(v.state.kind).toBe('starting')
  })

  it('goes straight to the offer in Brave, downloads on accept with progress, then listens on the device', async () => {
    const od = fakeOnDevice()
    const store = memoryStore()
    const v = make({ onDevice: od.engine, nativeBroken: true, store })
    expect(v.engine).toBe('on-device')
    v.start()
    expect(v.state).toEqual({ kind: 'offer', downloadMb: 90, serviceFailed: false })
    expect(FakeRecognition.last).toBeNull()
    v.acceptOnDevice()
    expect(store.data.get(ON_DEVICE_CHOICE_KEY)).toBe('1')
    expect(v.state).toEqual({ kind: 'loading', progress: null })
    od.progress(0.42)
    expect(v.state).toEqual({ kind: 'loading', progress: 0.42 })
    od.resolve()
    await vi.waitFor(() => expect(v.state.kind).toBe('starting'))
    rec().onaudiostart?.()
    expect(v.state.kind).toBe('listening')
    rec().onspeechend?.()
    expect(v.state.kind).toBe('processing')
    rec().emitResult('מלחמת הכוכבים', true)
    expect(v.state).toEqual({ kind: 'result', text: 'מלחמת הכוכבים' })
  })

  it('uses the on-device recognizer without asking once it was chosen, also where the browser has one', async () => {
    const od = fakeOnDevice()
    const store = memoryStore()
    store.setItem(ON_DEVICE_CHOICE_KEY, '1')
    const v = make({ onDevice: od.engine, store })
    expect(v.engine).toBe('on-device')
    v.start()
    expect(v.state.kind).toBe('loading')
    od.resolve()
    await vi.waitFor(() => expect(v.state.kind).toBe('starting'))
  })

  it('reports a model that cannot load, and stopping during the download drops its result', async () => {
    const od = fakeOnDevice()
    const store = memoryStore()
    store.setItem(ON_DEVICE_CHOICE_KEY, '1')
    const v = make({ onDevice: od.engine, store })
    v.start()
    od.reject(new Error('blocked'))
    await vi.waitFor(() => expect(v.state).toEqual({ kind: 'error', messageKey: 'web_voice_error_model', retryable: true }))

    const w = make({ onDevice: od.engine, store })
    w.start()
    w.stop()
    od.resolve()
    await Promise.resolve()
    await Promise.resolve()
    expect(w.state.kind).toBe('idle')
  })
})

describe('mapRecognitionError', () => {
  it('maps Web Speech and on-device codes to messages', () => {
    expect(mapRecognitionError('no-speech')).toEqual({ messageKey: 'voice_error_speech_timeout', retryable: true })
    expect(mapRecognitionError('audio-capture').messageKey).toBe('web_voice_error_no_microphone')
    expect(mapRecognitionError('audio-busy').messageKey).toBe('voice_error_audio')
    expect(mapRecognitionError('not-allowed')).toEqual({ messageKey: 'web_voice_error_permission_blocked', retryable: true })
    expect(mapRecognitionError('service-not-allowed').serviceFailed).toBe(true)
    expect(mapRecognitionError('language-not-supported')).toEqual({ messageKey: 'web_voice_error_language', retryable: false, serviceFailed: true })
    expect(mapRecognitionError('weird').messageKey).toBe('voice_error_unknown')
  })

  it('reads `network` as a missing service while online, as a lost connection offline', () => {
    expect(mapRecognitionError('network', true)).toEqual({ messageKey: 'web_voice_error_service', retryable: false, serviceFailed: true })
    expect(mapRecognitionError('network', false)).toEqual({ messageKey: 'voice_error_network', retryable: true })
    expect(mapRecognitionError('model-failed', false).messageKey).toBe('voice_error_network')
  })
})

describe('pickEngine', () => {
  const base = { native: true, onDevice: true, nativeBroken: false, preferOnDevice: false }
  it("prefers the browser's recognizer (Chrome, Edge, Safari)", () => {
    expect(pickEngine(base)).toBe('native')
  })
  it('uses the on-device one where the browser has none (Firefox) or a broken one (Brave), or after the viewer chose it', () => {
    expect(pickEngine({ ...base, native: false })).toBe('on-device')
    expect(pickEngine({ ...base, nativeBroken: true })).toBe('on-device')
    expect(pickEngine({ ...base, preferOnDevice: true })).toBe('on-device')
  })
  it('hides the button where nothing can work', () => {
    expect(pickEngine({ ...base, native: false, onDevice: false })).toBeNull()
    expect(pickEngine({ ...base, nativeBroken: true, onDevice: false })).toBeNull()
    expect(pickEngine({ ...base, preferOnDevice: true, onDevice: false })).toBe('native')
  })
})
