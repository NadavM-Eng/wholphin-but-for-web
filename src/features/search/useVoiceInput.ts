import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { createOnDeviceEngine, onDeviceSupported } from './onDeviceRecognition'
import { browserRecognizerBroken, speechRecognitionCtor, VoiceInput, type VoiceState } from './voiceInput'
import { speechLang, whisperLanguage } from './voiceLang'
import { WhisperClient } from './whisperClient'

/**
 * One recognizer per page (upstream: the ViewModel's VoiceInputManager), stopped when the page goes away. `locale` is
 * the app's interface language; the on-device model's worker starts only when a press needs it and ends with the page.
 */
export function useVoiceInput(locale: string): { voice: VoiceInput; state: VoiceState; partial: string } {
  const client = useMemo(() => (onDeviceSupported() ? new WhisperClient() : null), [])
  const voice = useMemo(
    () =>
      new VoiceInput({
        native: speechRecognitionCtor(),
        onDevice: client ? createOnDeviceEngine(client, () => whisperLanguage(locale)) : null,
        lang: () => speechLang(locale),
        nativeBroken: browserRecognizerBroken(),
        secure: typeof window === 'undefined' || window.isSecureContext,
      }),
    [client, locale],
  )
  const state = useSyncExternalStore(voice.subscribe, () => voice.state, () => voice.state)
  const partial = useSyncExternalStore(voice.subscribe, () => voice.partial, () => voice.partial)
  // LifecycleResumeEffect onPauseOrDispose -> stopListening
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') voice.stop()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      voice.stop()
    }
  }, [voice])
  useEffect(() => () => client?.dispose(), [client])
  return { voice, state, partial }
}
