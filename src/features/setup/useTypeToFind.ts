// "Start typing anywhere to find someone": a letter typed while no text field has focus goes into the sign-in page's name filter.
import { useEffect, useRef } from 'react'

/** True for a key press that types one visible character (no shortcut, no Space, no composition). */
export function isTypingKey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'isComposing'>): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return false
  return [...e.key].length === 1 && e.key.trim() !== ''
}

const TEXT_TARGET = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]'

/** While `enabled`, a typing key outside any text field (and with no dialog open) calls `onChar` instead of reaching the page. */
export function useTypeToFind(enabled: boolean, onChar: (ch: string) => void) {
  const cb = useRef(onChar)
  useEffect(() => {
    cb.current = onChar
  })
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isTypingKey(e)) return
      const target = e.target instanceof Element ? e.target : null
      if (target?.closest(TEXT_TARGET)) return
      if (document.querySelector('[role="dialog"], [role="menu"]')) return
      e.preventDefault()
      cb.current(e.key)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [enabled])
}
