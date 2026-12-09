// The search page's handle on the on-device speech worker: starts it on first use, loads the Whisper model with
// download progress, transcribes 16 kHz audio, and ends the worker when the page no longer needs it.
import { WHISPER_MODEL, type WhisperModel, type WhisperRequest, type WhisperResponse } from './whisperProtocol'

export type Progress = (fraction: number | null) => void

export class WhisperClient {
  private worker: Worker | null = null
  private ready: Promise<void> | null = null
  private nextId = 0
  private readonly model: WhisperModel
  private readonly makeWorker: () => Worker

  constructor(
    model: WhisperModel = WHISPER_MODEL,
    makeWorker: () => Worker = () => new Worker(new URL('./whisperWorker.ts', import.meta.url), { type: 'module', name: 'voice-search' }),
  ) {
    this.model = { model: model.model, revision: model.revision, dtype: model.dtype }
    this.makeWorker = makeWorker
  }

  private ensureWorker(): Worker {
    if (!this.worker) this.worker = this.makeWorker()
    return this.worker
  }

  /** Downloads (first time) and loads the model; resolves once it can transcribe. */
  load(onProgress: Progress): Promise<void> {
    if (this.ready) return this.ready
    const w = this.ensureWorker()
    const ready = new Promise<void>((resolve, reject) => {
      const onMessage = (e: MessageEvent<WhisperResponse>) => {
        const m = e.data
        if (m.type === 'progress') onProgress(m.total > 0 ? Math.min(1, m.loaded / m.total) : null)
        else if (m.type === 'ready') done(() => resolve())
        else if (m.type === 'error' && m.id == null) done(() => reject(new Error(m.message)))
      }
      const onError = (e: ErrorEvent) => done(() => reject(new Error(e.message || 'worker failed')))
      const done = (settle: () => void) => {
        w.removeEventListener('message', onMessage)
        w.removeEventListener('error', onError)
        settle()
      }
      w.addEventListener('message', onMessage)
      w.addEventListener('error', onError)
      w.postMessage({ type: 'load', ...this.model } satisfies WhisperRequest)
    })
    this.ready = ready
    ready.catch(() => {
      if (this.ready === ready) this.dispose()
    })
    return ready
  }

  transcribe(audio: Float32Array, language: string | null): Promise<string> {
    const w = this.ensureWorker()
    const id = ++this.nextId
    return new Promise<string>((resolve, reject) => {
      const onMessage = (e: MessageEvent<WhisperResponse>) => {
        const m = e.data
        if ((m.type === 'result' || m.type === 'error') && m.id === id) {
          w.removeEventListener('message', onMessage)
          if (m.type === 'result') resolve(m.text)
          else reject(new Error(m.message))
        }
      }
      w.addEventListener('message', onMessage)
      w.postMessage({ type: 'transcribe', id, audio, language, ...this.model } satisfies WhisperRequest, [audio.buffer])
    })
  }

  /** Ends the worker and frees the model's memory; the next use starts again (from the browser's cache). */
  dispose() {
    this.worker?.terminate()
    this.worker = null
    this.ready = null
  }
}
