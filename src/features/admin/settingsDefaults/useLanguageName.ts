// A three-letter language code's name in the admin panel's own language (Jellyfin's culture list names them in English), from the browser's language names.
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { useCultures } from '../api/libraries'

export function useLanguageName(): (code: string) => string {
  const { i18n } = useTranslation()
  const cultures = useCultures()
  return useCallback(
    (code: string) => {
      const c = cultures.data?.find((x) => x.ThreeLetterISOLanguageName === code || x.ThreeLetterISOLanguageNames?.includes(code))
      const two = c?.TwoLetterISOLanguageName
      try {
        const name = two ? new Intl.DisplayNames([i18n.language], { type: 'language' }).of(two) : undefined
        if (name && name !== two) return name
      } catch {
        // a code the browser has no name for: Jellyfin's
      }
      return c?.DisplayName ?? code
    },
    [cultures.data, i18n.language],
  )
}

/** Jellyfin's languages as list options, named in the panel's language, in its alphabetical order, each code once. */
export function useLanguageOptions(): { value: string; label: string }[] {
  const { i18n } = useTranslation()
  const cultures = useCultures()
  const name = useLanguageName()
  const seen = new Set<string>()
  const out: { value: string; label: string }[] = []
  for (const c of cultures.data ?? []) {
    const code = c.ThreeLetterISOLanguageName
    if (!code || seen.has(code)) continue
    seen.add(code)
    out.push({ value: code, label: name(code) })
  }
  return out.sort((a, b) => a.label.localeCompare(b.label, i18n.language))
}
