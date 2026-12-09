// Lazy loading of the admin panel's texts: every src/i18n/extra/admin/<lang>/<area>.json is added to the i18next bundle of its language on first use (English complete, other languages partial).
import i18next, { type i18n as I18n } from 'i18next'

type TextFile = { default: Record<string, string> }
type Loaders = Record<string, () => Promise<TextFile>>

// One lazy chunk per area file; a new area or language file is picked up without touching this module.
const FILES = import.meta.glob<TextFile>('./extra/admin/*/*.json')

/** The language of a text file from its path (…/admin/<lang>/<area>.json); English when the path names none. */
export const languageOf = (path: string): string => /\/admin\/([^/]+)\/[^/]+\.json$/.exec(path)?.[1] ?? 'en'

/** Per instance, the languages loaded or loading. */
const loaded = new WeakMap<I18n, Map<string, Promise<void>>>()

/** The admin text language for an interface language: its base tag ("he" for "he-IL"). */
const baseOf = (lang: string | undefined) => (lang ?? 'en').split('-')[0]!.toLowerCase()

/**
 * Adds the admin texts to `instance` (default: the app's i18next): English always, plus the files of `language`
 * (default: the instance's current language), each to its language. Loads each language once per instance; a key a
 * language lacks falls back to English, as it does for every `web_` string. `files` is for tests.
 */
export function loadAdminTexts(instance: I18n = i18next, files: Loaders = FILES, language: string | undefined = instance.language): Promise<void> {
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
      const p = Promise.all(
        Object.entries(files)
          .filter(([path]) => languageOf(path) === lang)
          .map(async ([, load]) => (await load()).default),
      )
        .then((texts) => {
          for (const t of texts) instance.addResourceBundle(lang, 'translation', t, true, true)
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
