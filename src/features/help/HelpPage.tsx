// /help: the picture guides (designer, GD-Format): "What do you need help with?", one large tile per guide (icon, title, steps and time), "Still stuck?"; opened from the sign-in page it also has a back arrow and the language switch.
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { nav } from '../../app/nav'
import { PageLanguageSwitch } from '../setup/PageLanguageSwitch'
import { GUIDES, guideReady, visibleSteps } from './guides'
import { HelpIcon } from './HelpIcon'
import styles from './HelpPage.module.css'
import { useHelpTexts } from './helpTexts'

export default function HelpPage() {
  const { t, i18n } = useTranslation()
  const ready = useHelpTexts()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const fromSignIn = params.get('from') === 'signin'
  // back where the person came from; a page opened by its address goes to the sign-in page or Home instead of leaving the site
  const leave = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) void navigate(-1)
    else void navigate(fromSignIn ? nav.users() : nav.home(), { replace: true })
  }
  if (!ready) return null
  return (
    <div className={styles.page} data-help-list>
      <header className={styles.head}>
        <button type="button" className={styles.back} onClick={leave} aria-label={t('web_help_back')} data-focusable data-help-leave>
          <HelpIcon name="back" size={24} />
        </button>
        <h1 className={styles.title}>{t('web_help_title')}</h1>
        {fromSignIn && <PageLanguageSwitch />}
      </header>
      <p className={styles.question}>{t('web_help_question')}</p>
      <ul className={styles.list}>
        {GUIDES.map((g, i) => {
          const open = guideReady(g, i18n.language)
          const n = visibleSteps(g, { fromSignIn }).length
          const inner = (
            <>
              <span className={styles.icon} aria-hidden="true">
                <HelpIcon name={g.icon} size={26} />
              </span>
              <span className={styles.text}>
                <span className={styles.name}>{t(g.title)}</span>
                <span className={styles.meta}>
                  {open ? `${t('web_help_steps', { count: n })} · ${t('web_help_about_a_minute')}` : t('web_help_coming_soon')}
                </span>
              </span>
            </>
          )
          return (
            <li key={g.id}>
              {open ? (
                <Link className={styles.guide} to={nav.helpGuide(g.id, 1, fromSignIn)} data-focusable data-focus-default={i === 0 || undefined} data-help-open={g.id}>
                  {inner}
                </Link>
              ) : (
                <div className={styles.guide} data-help-soon={g.id} aria-disabled="true">
                  {inner}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className={styles.stuck}>{t('web_help_still_stuck')}</p>
    </div>
  )
}
