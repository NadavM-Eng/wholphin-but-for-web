// Arrow-key hand-off from native selects and one-line number fields back to the app's spatial navigation, built on fieldArrowExit.
import type { KeyboardEvent } from 'react'
import { moveFocus } from '../../../app/spatialNav'
import { fieldArrowExit, type ExitDirection } from '../../../ui/lib/fieldArrowExit'

/**
 * Which way an arrow key leaves a field, or null when the key stays with the field.
 * `choice` (a native select): Up and Down belong to the select, so only Left and Right leave.
 * `text` (also the number field, which is a text input with a numeric keypad): the rules of the app's other fields.
 */
export function exitDirection(
  e: Pick<KeyboardEvent<HTMLElement>, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>,
  field: { value: string; selectionStart: number | null; selectionEnd: number | null },
  rtl: boolean,
  mode: 'choice' | 'text',
): ExitDirection | null {
  const modified = e.altKey || e.ctrlKey || e.metaKey || e.shiftKey
  const dir = fieldArrowExit(e.key, mode === 'choice' ? { value: '', selectionStart: 0, selectionEnd: 0 } : field, rtl, modified)
  if (mode === 'choice' && (dir === 'up' || dir === 'down')) return null
  return dir
}

/** onKeyDown handler: moves focus out of the field when `exitDirection` says so. */
export function handleFieldExit(e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>, mode: 'choice' | 'text'): void {
  const el = e.currentTarget
  const rtl = getComputedStyle(el).direction === 'rtl'
  const field = el instanceof HTMLInputElement ? el : { value: '', selectionStart: 0, selectionEnd: 0 }
  const dir = exitDirection(e, field, rtl, mode)
  if (dir && moveFocus(dir)) e.preventDefault()
}
