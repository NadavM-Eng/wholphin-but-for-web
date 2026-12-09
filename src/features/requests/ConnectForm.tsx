// "Connect your account to request" (R-States): the Jellyfin password and Connect, inline on the page; other sign-in ways stay in Settings.
import clsx from 'clsx'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { linkSeerr, SeerrLoginFailure } from '../../api/seerr'
import { useSession } from '../../api/session'
import { nav } from '../../app/nav'
import { CalButton } from '../calendar/CalButton'
import { CalIcon } from '../calendar/CalIcon'
import styles from './ConnectForm.module.css'

/** Stand-ins (private-use characters) where the name and the Settings link go in the translated note. */
const NAME = ''
const WHERE = ''

export type ConnectFormProps = {
  /** After "Connect again": the expired connection's heading. */
  again?: boolean
}

export function ConnectForm({ again }: ConnectFormProps) {
  const { t } = useTranslation()
  const session = useSession()
  const name = session?.user.name ?? ''
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const field = useRef<HTMLInputElement>(null)

  const submit = async () => {
    if (busy || !name) return
    setBusy(true)
    setError(null)
    try {
      // the page turns to the list once Seerr has the person signed in
      await linkSeerr('jellyfin', name, password)
    } catch (e) {
      const kind = e instanceof SeerrLoginFailure ? e.kind : 'other'
      setError(kind === 'invalidCredentials' ? t('web_request_connect_wrong_password') : t('web_request_connect_failed'))
      field.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  // "Signed in to Jellyfin as {{name}}. Other ways … are in {{where}}.": the name as an isolate, the place as a link
  const note: ReactNode[] = t('web_request_connect_note', { name: NAME, where: WHERE })
    .split(/(|)/)
    .map((part, i) =>
      part === NAME ? (
        <bdi key={i}>{name}</bdi>
      ) : part === WHERE ? (
        <Link key={i} to={nav.settingsTopic('home')} className={styles.link} data-focusable>
          {`${t('settings')} › ${t('home')}`}
        </Link>
      ) : (
        part
      ),
    )

  return (
    <form
      className={styles.connect}
      data-request-state="connect"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <span className={styles.icon}>
        <CalIcon name="link" size={28} strokeWidth={1.8} />
      </span>
      <h2 className={styles.title}>{again ? t('web_request_expired') : t('web_request_not_linked_title')}</h2>
      <p className={styles.body}>{t('web_request_not_linked_body')}</p>
      {/* for password managers: the account the password belongs to */}
      <input type="text" name="username" autoComplete="username" value={name} readOnly hidden />
      <div className={styles.row}>
        <label className={clsx(styles.field, error && styles.fieldError)}>
          <input
            ref={field}
            type="password"
            name="password"
            autoComplete="current-password"
            enterKeyHint="go"
            aria-label={t('password')}
            aria-invalid={error ? true : undefined}
            value={password}
            data-focusable
            data-request-password
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void submit()
              }
            }}
            onChange={(e) => {
              setPassword(e.target.value)
              setError(null)
            }}
          />
        </label>
        <CalButton variant="filled" disabled={busy || !name} onClick={() => void submit()} data-request-connect>
          {t('web_request_connect')}
        </CalButton>
      </div>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.note}>{note}</p>
    </form>
  )
}
