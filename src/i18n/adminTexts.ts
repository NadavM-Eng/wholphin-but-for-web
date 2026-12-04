// Lazy loading of the admin panel's English texts: every src/i18n/extra/admin/en/<area>.json is added to the i18next bundle on first use.
import i18next, { type i18n as I18n } from 'i18next'

type TextFile = { default: Record<string, string> }
type Loaders = Record<string, () => Promise<TextFile>>

// One lazy chunk per area file; a new area file is picked up without touching this module.
const FILES = import.meta.glob<TextFile>('./extra/admin/en/*.json')

const loaded = new WeakMap<I18n, Promise<void>>()

/**
 * Adds the English admin texts to `instance` (default: the app's i18next). Loads once per instance; other languages
 * fall back to these English keys, as they do for every `web_` string. `files` is for tests.
 */
export function loadAdminTexts(instance: I18n = i18next, files: Loaders = FILES): Promise<void> {
  const known = loaded.get(instance)
  if (known) return known
  const p = Promise.all(Object.values(files).map((load) => load()))
    .then((mods) => {
      for (const mod of mods) instance.addResourceBundle('en', 'translation', mod.default, true, true)
    })
    .catch((err: unknown) => {
      loaded.delete(instance)
      throw err
    })
  loaded.set(instance, p)
  return p
}
