// The Request content search field: 48 high with a 1PX outline, the magnifier, the typed words in their own direction, and × (or Escape) to clear; typing searches by itself.
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { lastInput } from '../../ui'
import { CalIcon } from '../calendar/CalIcon'
import cal from '../calendar/calendar.module.css'
import styles from './RequestSearchField.module.css'

export type RequestSearchFieldProps = {
  value: string
  onChange: (v: string) => void
  inputRef: RefObject<HTMLInputElement | null>
}

export function RequestSearchField({ value, onChange, inputRef }: RequestSearchFieldProps) {
  const { t } = useTranslation()
  const label = t('web_request_search_placeholder')
  // The focus ring shows when the keyboard brought focus here, and goes once the person types (R-Controls:
  // "Focused, typing" has none). A text field matches :focus-visible for any focus, so CSS alone cannot tell.
  const [ring, setRing] = useState(false)
  const arriving = useRef(false)

  // The field takes focus on arrival with a mouse or keyboard, not on touch screens (no surprise keyboard).
  useLayoutEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.setAttribute('data-focus-default', '')
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const a = document.activeElement
    if (!a || a === document.body || !a.closest('[data-page-root]')) {
      arriving.current = true
      input.focus({ preventScroll: true })
      arriving.current = false
    }
    // on mount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <label className={styles.field} data-request-search data-ring={ring || undefined}>
      <span className={styles.icon} aria-hidden>
        <CalIcon name="search" size={20} />
      </span>
      <input
        ref={inputRef}
        type="search"
        dir="auto"
        className={styles.input}
        value={value}
        placeholder={label}
        aria-label={label}
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        data-focusable
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setRing(!arriving.current && lastInput() === 'keyboard')}
        onBlur={() => setRing(false)}
        onKeyDown={(e) => {
          if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') setRing(false)
          if (e.key === 'Escape' && value) {
            e.preventDefault()
            e.stopPropagation()
            onChange('')
          }
        }}
      />
      {value && (
        <button
          type="button"
          className={`${cal.interactive} ${styles.clear}`}
          aria-label={t('web_request_clear')}
          data-focusable
          data-request-clear
          onClick={() => {
            onChange('')
            inputRef.current?.focus()
          }}
        >
          <CalIcon name="close" size={18} />
        </button>
      )}
    </label>
  )
}
