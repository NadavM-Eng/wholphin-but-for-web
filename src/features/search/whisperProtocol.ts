// Messages between the search page and the on-device speech worker (whisperWorker.ts), and the model it loads.

/**
 * Whisper base (multilingual, 74 M parameters), 8-bit ONNX export by onnx-community (weights MIT, OpenAI): about
 * 77 MB, English and Hebrew. Pinned to one revision so a change on the model hub cannot change the app.
 */
export const WHISPER_MODEL = {
  model: 'onnx-community/whisper-base',
  revision: '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c',
  dtype: 'q8',
  /** Model files plus ONNX Runtime's WebAssembly, rounded up: the size the download question names. */
  downloadMb: 90,
} as const

export type WhisperModel = { model: string; revision: string; dtype: string }

export type WhisperRequest =
  | ({ type: 'load' } & WhisperModel)
  | ({ type: 'transcribe'; id: number; audio: Float32Array; language: string | null } & WhisperModel)

export type WhisperResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'result'; id: number; text: string; ms: number }
  | { type: 'error'; id?: number; message: string }

/**
 * Whisper writes sentences ("Spring.", "Who?"); a search query is words: surrounding blanks and the closing
 * punctuation go.
 */
export function cleanTranscript(text: string): string {
  return text.trim().replace(/[\s.,!?;:…。،؟]+$/u, '').trim()
}
