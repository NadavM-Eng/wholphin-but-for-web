// Which language voice search listens for: a regional tag for the browser's recognizer (Hebrew is he-IL) and a
// Whisper language code for the on-device one, both from the app's interface language.

/** Old ISO 639 codes some browsers still report. */
const LEGACY: Record<string, string> = { iw: 'he', in: 'id', ji: 'yi' }

/** The region the recognizers expect for a bare language (Chrome's and Edge's lists name regional variants: he-IL). */
const DEFAULT_REGION: Record<string, string> = {
  ar: 'ar-SA',
  be: 'be-BY',
  ca: 'ca-ES',
  cs: 'cs-CZ',
  da: 'da-DK',
  de: 'de-DE',
  el: 'el-GR',
  en: 'en-US',
  es: 'es-ES',
  et: 'et-EE',
  fi: 'fi-FI',
  fr: 'fr-FR',
  he: 'he-IL',
  hr: 'hr-HR',
  hu: 'hu-HU',
  id: 'id-ID',
  it: 'it-IT',
  ja: 'ja-JP',
  ko: 'ko-KR',
  lo: 'lo-LA',
  lv: 'lv-LV',
  nb: 'nb-NO',
  nl: 'nl-NL',
  nn: 'nb-NO',
  pl: 'pl-PL',
  pt: 'pt-PT',
  ro: 'ro-RO',
  ru: 'ru-RU',
  sk: 'sk-SK',
  sl: 'sl-SI',
  sq: 'sq-AL',
  sr: 'sr-RS',
  sv: 'sv-SE',
  th: 'th-TH',
  tr: 'tr-TR',
  uk: 'uk-UA',
  vi: 'vi-VN',
  zh: 'zh-CN',
}

function parts(tag: string): { lang: string; region: string | null } {
  const [raw = '', ...rest] = tag.trim().replace(/_/g, '-').split('-')
  const lower = raw.toLowerCase()
  const region = rest.find((p) => /^[a-z]{2}$|^\d{3}$/i.test(p)) ?? null
  return { lang: LEGACY[lower] ?? lower, region: region ? region.toUpperCase() : null }
}

/**
 * The recognizer language for the app's interface language: the app's own region if it has one (en-GB, pt-BR), else
 * the region of the first browser language in the same language (a viewer with `en-GB` in the browser), else the
 * usual region, else the bare language.
 */
export function speechLang(appLocale: string, browserLanguages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages ?? []): string {
  const app = parts(appLocale || 'en')
  if (!app.lang) return 'en-US'
  if (app.region) return `${app.lang}-${app.region}`
  for (const b of browserLanguages) {
    const p = parts(b)
    if (p.lang === app.lang && p.region) return `${p.lang}-${p.region}`
  }
  return DEFAULT_REGION[app.lang] ?? app.lang
}

/** Whisper's languages (its tokenizer's language tokens), by ISO 639-1 code where there is one. */
const WHISPER_LANGUAGES = new Set(
  (
    'en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no th ur hr bg lt la mi ml cy ' +
    'sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo ' +
    'uz fo ht ps tk nn mt sa lb my bo tl mg as tt haw ln ha ba jw su yue'
  ).split(' '),
)

/** The Whisper language to force for the app's interface language, or null to let the model detect it. */
export function whisperLanguage(appLocale: string): string | null {
  const { lang } = parts(appLocale || 'en')
  const code = lang === 'nb' ? 'no' : lang
  return WHISPER_LANGUAGES.has(code) ? code : null
}
