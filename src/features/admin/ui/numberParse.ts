// Pure parsing of what is typed into a NumberField.

export type NumberRules = { min?: number; max?: number; integer?: boolean }

/** The number in `text`, or null when it is empty or not a number (a comma counts as the decimal point). */
export function parseNumber(text: string, rules: NumberRules = {}): number | null {
  const t = text.trim().replace(',', '.')
  if (t === '' || !/^-?\d*\.?\d*$/.test(t) || t === '-' || t === '.' || t === '-.') return null
  const n = Number(t)
  if (!Number.isFinite(n)) return null
  return rules.integer ? Math.trunc(n) : n
}

/** `n` held inside min and max. */
export function clampNumber(n: number, rules: NumberRules = {}): number {
  let v = n
  if (rules.min != null && v < rules.min) v = rules.min
  if (rules.max != null && v > rules.max) v = rules.max
  return v
}

/** True while the text is something a number could still grow out of ("", "-", "1.", "-0."). */
export function isPartialNumber(text: string, rules: NumberRules = {}): boolean {
  const allowNegative = rules.min == null || rules.min < 0
  const pattern = rules.integer ? (allowNegative ? /^-?\d*$/ : /^\d*$/) : allowNegative ? /^-?\d*[.,]?\d*$/ : /^\d*[.,]?\d*$/
  return pattern.test(text)
}
