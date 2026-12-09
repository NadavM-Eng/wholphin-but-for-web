// The עברית | English switch in the top row of the sign-in, sign-up and reset pages: applies at once and is remembered in this browser (decision: a prominent language switch; placement: designer, boards SI and SU).
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import { chooseLanguage, LOCALES } from '../../i18n'
import styles from './LanguageSwitch.module.css'
import { languageOrder } from './signupView'

/** The pair the owner asked for; English left, עברית right, in every page direction (designer, flow test G08). */
const PAGE_LANGUAGES = ['en', 'he'] as const

export function PageLanguageSwitch() {
  const { t, i18n } = useTranslation()
  const current = i18n.language.split('-')[0]
  return (
    <div className={styles.page} data-page-language>
      {/* no word label and no globe (owner): each language's name in its own script */}
      <div className={styles.switch} role="radiogroup" aria-label={t('web_page_language')} dir="ltr">
        {languageOrder(PAGE_LANGUAGES).map((tag) => (
          <button
            key={tag}
            type="button"
            role="radio"
            aria-checked={tag === current}
            lang={tag}
            dir="auto"
            data-focusable
            className={clsx(styles.option, tag === current && styles.on)}
            onClick={() => void chooseLanguage(tag)}
          >
            {LOCALES.find((l) => l.tag === tag)?.nativeName ?? tag}
          </button>
        ))}
      </div>
    </div>
  )
}
