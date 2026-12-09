// The typed search text, settled: it follows the field 300 ms after the last keystroke (no Search button), and at once when cleared.
import { useEffect, useState } from 'react'

/** Typing searches after this pause (R-Controls: "Typing searches after 300 ms"). */
export const REQUEST_SEARCH_DEBOUNCE_MS = 300

/**
 * `value` after `ms` without a change. The first value is taken at once (a link with ?q= searches straight away), and
 * an empty value too (clearing the field shows "Your requests" without a pause).
 */
export function useDebouncedValue(value: string, ms = REQUEST_SEARCH_DEBOUNCE_MS): string {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    if (value === settled) return
    const id = setTimeout(() => setSettled(value), value === '' ? 0 : ms)
    return () => clearTimeout(id)
  }, [value, settled, ms])
  return value === '' ? '' : settled
}
