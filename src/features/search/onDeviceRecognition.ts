// On-device voice search: records the microphone, cuts the phrase with SpeechGate and has Whisper (whisperClient.ts)
// transcribe it. It behaves like the browser's SpeechRecognition, so voiceInput.ts drives both the same way.
import { SpeechGate } from './speechGate'
import type { OnDeviceEngine, RecognitionLike, RecognitionResultEvent } from './voiceInput'
import type { WhisperClient } from './whisperClient'
import { WHISPER_MODEL } from './whisperProtocol'

/** Error codes beyond the Web Speech ones (mapRecognitionError knows them). */
export const ON_DEVICE_ERRORS = { modelFailed: 'model-failed', micBusy: 'audio-busy' } as const

const FRAME = 2048
const TARGET_RATE = 16000

/** getUserMedia failures -> Web Speech error codes. */
export function micErrorCode(e: unknown): string {
  const name = e instanceof DOMException || e instanceof Error ? e.name : ''
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'not-allowed'
    case 'NotReadableError':
    case 'AbortError':
      return ON_DEVICE_ERRORS.micBusy
    default:
      return 'audio-capture'
  }
}

/** Whether this browser can run the on-device recognizer at all (secure page, microphone, WebAssembly, workers). */
export function onDeviceSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    typeof WebAssembly === 'object' &&
    typeof Worker === 'function' &&
    typeof AudioContext === 'function' &&
    typeof OfflineAudioContext === 'function' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function'
  )
}

function rmsOf(data: Float32Array): number {
  let sum = 0
  for (let i = 0; i < data.length; i++) sum += data[i] * data[i]
  return Math.sqrt(sum / data.length)
}

/** Mono samples at the context's rate -> 16 kHz, Whisper's input, resampled by the browser. */
async function to16k(samples: Float32Array, rate: number): Promise<Float32Array> {
  if (rate === TARGET_RATE) return samples
  const out = new OfflineAudioContext(1, Math.max(1, Math.ceil((samples.length * TARGET_RATE) / rate)), TARGET_RATE)
  const buf = out.createBuffer(1, samples.length, rate)
  buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0)
  const src = out.createBufferSource()
  src.buffer = buf
  src.connect(out.destination)
  src.start()
  const rendered = await out.startRendering()
  return rendered.getChannelData(0).slice()
}

export class OnDeviceRecognition implements RecognitionLike {
  lang = ''
  continuous = false
  interimResults = false
  maxAlternatives = 1
  onstart: (() => void) | null = null
  onaudiostart: (() => void) | null = null
  onspeechend: (() => void) | null = null
  onresult: ((e: RecognitionResultEvent) => void) | null = null
  onerror: ((e: { error: string }) => void) | null = null
  onend: (() => void) | null = null

  private readonly transcribe: (audio: Float32Array) => Promise<string>
  private stream: MediaStream | null = null
  private ctx: AudioContext | null = null
  private chunks: Float32Array[] = []
  private gate = new SpeechGate()
  private over = false
  private finishing = false

  constructor(transcribe: (audio: Float32Array) => Promise<string>) {
    this.transcribe = transcribe
  }

  start() {
    void this.capture()
  }

  /** Ends listening: what was said so far is transcribed. */
  stop() {
    if (this.gate.speechHeard) void this.finish()
    else this.abort()
  }

  /** Ends at once, without events (as the browser's recognizer after abort(), whose events voiceInput ignores). */
  abort() {
    this.over = true
    this.release()
  }

  private release() {
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = null
    const ctx = this.ctx
    this.ctx = null
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined)
  }

  private fail(code: string) {
    if (this.over) return
    this.over = true
    this.release()
    this.onerror?.({ error: code })
    this.onend?.()
  }

  private async capture() {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch (e) {
      this.fail(micErrorCode(e))
      return
    }
    if (this.over) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    this.stream = stream
    try {
      const ctx = new AudioContext()
      this.ctx = ctx
      await ctx.resume()
      const source = ctx.createMediaStreamSource(stream)
      // ScriptProcessorNode is deprecated but runs in every engine without a separate worklet module; its output
      // goes through a silent gain so nothing is played.
      const proc = ctx.createScriptProcessor(FRAME, 1, 1)
      const silent = ctx.createGain()
      silent.gain.value = 0
      source.connect(proc)
      proc.connect(silent)
      silent.connect(ctx.destination)
      let frames = 0
      proc.onaudioprocess = (e) => {
        if (this.over || this.finishing) return
        const data = e.inputBuffer.getChannelData(0).slice()
        this.chunks.push(data)
        frames += data.length
        const event = this.gate.feed(rmsOf(data), (frames / ctx.sampleRate) * 1000)
        if (event === 'speech-end' || event === 'max-length') void this.finish()
        else if (event === 'no-speech') this.fail('no-speech')
      }
    } catch {
      this.fail('audio-capture')
      return
    }
    if (this.over) return
    this.onstart?.()
    this.onaudiostart?.()
  }

  private async finish() {
    if (this.over || this.finishing) return
    this.finishing = true
    const rate = this.ctx?.sampleRate ?? TARGET_RATE
    const total = this.chunks.reduce((n, c) => n + c.length, 0)
    const samples = new Float32Array(total)
    let at = 0
    for (const c of this.chunks) {
      samples.set(c, at)
      at += c.length
    }
    this.chunks = []
    // the microphone goes off as soon as the phrase is cut
    this.release()
    this.onspeechend?.()
    try {
      const text = await this.transcribe(await to16k(samples, rate))
      if (this.over) return
      this.over = true
      const alternative = Object.assign([{ transcript: text }], { isFinal: true })
      this.onresult?.({ resultIndex: 0, results: [alternative] })
      this.onend?.()
    } catch {
      this.finishing = false
      this.fail(ON_DEVICE_ERRORS.modelFailed)
    }
  }
}

/** The on-device engine for voiceInput.ts: Whisper in a worker, its language from the app's language. */
export function createOnDeviceEngine(client: WhisperClient, language: () => string | null): OnDeviceEngine {
  return {
    downloadMb: WHISPER_MODEL.downloadMb,
    prepare: (onProgress) => client.load(onProgress),
    create: () => new OnDeviceRecognition((audio) => client.transcribe(audio, language())),
  }
}
