// The top row of the sign-in, sign-up and reset pages: the "Wholphin Web" wordmark at the start, the language switch and the clock at the end (on phones the switch alone); all scroll away with the page.
import { useTranslation } from 'react-i18next'
import { Clock } from '../../app/shell/Clock'
import { usePrefs } from '../../stores/preferences'
import { HelpLink } from '../help/HelpLink'
import { PageLanguageSwitch } from './PageLanguageSwitch'
import styles from './Wordmark.module.css'

/**
 * Boards SI-*, SU-*: the clock sits in this row, never fixed over the page (flow test F01: on a phone the fixed clock
 * covered circles once the page scrolled).
 */
export function Wordmark() {
  const { t } = useTranslation()
  const showClock = usePrefs('showClock')
  return (
    <div className={styles.top}>
      {/* the name reads left to right in every page; its box follows the page, so it keeps to the page's start */}
      <span className={styles.wordmark}>
        <bdi dir="ltr">{t('web_login_wordmark')}</bdi>
      </span>
      {/* decision: a prominent עברית | English switch on the sign-in, sign-up and reset pages, just before the clock; on
          phones it takes the clock's place (designer: no clock is needed before sign-in) */}
      {/* the picture guides for new users */}
      <HelpLink />
      <PageLanguageSwitch />
      {showClock && (
        <span className={styles.clock}>
          <Clock placement="inline" />
        </span>
      )}
    </div>
  )
}
