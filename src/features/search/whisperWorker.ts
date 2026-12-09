// Web worker of the on-device voice search: runs Whisper through transformers.js (ONNX Runtime, WebAssembly)
// so recognition happens in the viewer's browser and the page stays responsive.
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers'
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { cleanTranscript, type WhisperRequest, type WhisperResponse } from './whisperProtocol'

// Our own copies of ONNX Runtime's WebAssembly files (CPU build) instead of the library's CDN default, which the
// app's Content-Security-Policy refuses. useWasmCache would turn the loader into a blob: script, also refused.
env.useWasmCache = false
env.allowLocalModels = false
const wasm = env.backends.onnx.wasm
if (wasm) {
  wasm.wasmPaths = { mjs: new URL(ortMjsUrl, self.location.href).href, wasm: new URL(ortWasmUrl, self.location.href).href }
  // Threads need a cross-origin-isolated page (SharedArrayBuffer); the app is not one, so one thread.
  wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(4, Math.floor((navigator.hardwareConcurrency || 2) / 2))) : 1
}

/**
 * A search phrase is a few words: a short token budget, and no repeated 3-token runs, keep a misheard clip from
 * running on ("dododo…") for many seconds.
 */
const GENERATION = { max_new_tokens: 32, no_repeat_ngram_size: 3 } as const

let asr: Promise<AutomaticSpeechRecognitionPipeline> | null = null
let loadedKey = ''

function post(msg: WhisperResponse) {
  self.postMessage(msg)
}

function load(model: string, revision: string, dtype: string): Promise<AutomaticSpeechRecognitionPipeline> {
  const key = `${model}@${revision}/${dtype}`
  if (asr && loadedKey === key) return asr
  loadedKey = key
  asr = pipeline('automatic-speech-recognition', model, {
    revision,
    dtype: dtype as 'q8',
    device: 'wasm',
    progress_callback: (p) => {
      if (p.status === 'progress_total') post({ type: 'progress', loaded: p.loaded, total: p.total })
    },
  })
  asr.catch(() => {
    asr = null
    loadedKey = ''
  })
  return asr
}

self.addEventListener('message', (e: MessageEvent<WhisperRequest>) => {
  const msg = e.data
  if (msg.type === 'load') {
    load(msg.model, msg.revision, msg.dtype).then(
      () => post({ type: 'ready' }),
      (err: unknown) => post({ type: 'error', message: String(err) }),
    )
  } else if (msg.type === 'transcribe') {
    const started = performance.now()
    load(msg.model, msg.revision, msg.dtype)
      .then((run) => run(msg.audio, { ...(msg.language ? { language: msg.language, task: 'transcribe' } : {}), ...GENERATION }))
      .then(
        (out) => {
          const text = cleanTranscript(Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text)
          post({ type: 'result', id: msg.id, text, ms: Math.round(performance.now() - started) })
        },
        (err: unknown) => post({ type: 'error', id: msg.id, message: String(err) }),
      )
  }
})
