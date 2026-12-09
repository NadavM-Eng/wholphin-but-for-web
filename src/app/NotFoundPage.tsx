// The page for an address the app does not know: the app's logo, a heading, one line of explanation, and buttons home and back.
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { AppLogo, Button, MaterialIcon } from '../ui'
import { nav } from './nav'
import styles from './NotFoundPage.module.css'

/**
 * Web only (upstream has no addresses): shown for any path no route matches, signed in or not, so it stands outside
 * the shell and brings its own look. Home is the main action and takes focus on arrival; Back shows only when this
 * tab has somewhere to go back to.
 */
export function NotFoundPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const home = useRef<HTMLElement>(null)
  const canGoBack = typeof window !== 'undefined' && window.history.length > 1

  useEffect(() => {
    if (!matchMedia('(hover: none)').matches) home.current?.focus({ preventScroll: true })
  }, [])

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <AppLogo size={72} />
        <h1 className={styles.title}>{t('web_not_found')}</h1>
        <p className={styles.message}>{t('web_not_found_message')}</p>
        <div className={styles.actions}>
          <Button
            ref={home}
            href={nav.home()}
            className={styles.button}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return
              e.preventDefault()
              navigate(nav.home())
            }}
          >
            <MaterialIcon name="home" />
            <span>{t('web_go_home')}</span>
          </Button>
          {canGoBack && (
            <Button className={styles.button} onClick={() => navigate(-1)}>
              <MaterialIcon name="arrow_back" className={styles.mirror} />
              <span>{t('web_back')}</span>
            </Button>
          )}
        </div>
      </div>
    </main>
  )
}
