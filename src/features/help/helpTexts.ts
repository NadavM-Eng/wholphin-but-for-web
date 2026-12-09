// The Help guides' texts: src/features/help/texts/<lang>.json is added to the i18next bundle of its language on first use (English always; a key a language lacks falls back to English).
import i18next, { type i18n as I18n } from 'i18next'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

type TextFile = { default: Record<string, string> }
type Loaders = Record<string, () => Promise<TextFile>>

const FILES = import.meta.glob<TextFile>('./texts/*.json')

/** The language of a text file from its path (…/texts/<lang>.json). */
export const languageOf = (path: string): string => /\/texts\/([^/]+)\.json$/.exec(path)?.[1] ?? 'en'

const loaded = new WeakMap<I18n, Map<string, Promise<void>>>()
const baseOf = (lang: string | undefined) => (lang ?? 'en').split('-')[0]!.toLowerCase()

/** Adds the Help texts of English and of `language` to `instance`, once per language and instance. */
export function loadHelpTexts(instance: I18n = i18next, language: string | undefined = instance.language, files: Loaders = FILES): Promise<void> {
  let langs = loaded.get(instance)
  if (!langs) {
    langs = new Map()
    loaded.set(instance, langs)
  }
  const byLang = langs
  const want = [...new Set(['en', baseOf(language)])]
  return Promise.all(
    want.map((lang) => {
      const known = byLang.get(lang)
      if (known) return known
      const entry = Object.entries(files).find(([path]) => languageOf(path) === lang)
      if (!entry) return Promise.resolve()
      const p = entry[1]()
        .then((t) => {
          instance.addResourceBundle(lang, 'translation', t.default, true, true)
        })
        .catch((err: unknown) => {
          byLang.delete(lang)
          throw err
        })
      byLang.set(lang, p)
      return p
    }),
  ).then(() => undefined)
}

/** True once the Help texts of the current language are in the bundle (a failed load shows the keys rather than nothing). */
export function useHelpTexts(): boolean {
  const { i18n } = useTranslation()
  const language = i18n.language
  const [readyFor, setReadyFor] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    const done = () => {
      if (live) setReadyFor(language)
    }
    loadHelpTexts(i18n, language).then(done, done)
    return () => {
      live = false
    }
  }, [i18n, language])
  return readyFor === language
}
