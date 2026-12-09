// The Quick Connect dialog of the sign-in page (designer, boards QC-*, redrawn): one centred column with the QR large at the top, then "or type a code" and the code in boxes, "Use name and password" and Close; it signs this screen in by itself and says as whom.
import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { deviceFromUserAgent } from '../../api/qcPopup/device'
import { initiateQuickConnect, SessionError, waitForQuickConnect, type SavedServer } from '../../api/session'
import { nav } from '../../app/nav'
import { CircularProgress, Dialog } from '../../ui'
import { qcDeviceLabel } from '../settings/qcPopupText'
import { QcCodeBoxes } from '../settings/QcCodeBoxes'
import styles from './QuickConnectDialog.module.css'
import { QuickConnectQr } from './QuickConnectQr'
import { errorDetail } from './setupHelpers'
import { SignInIcon } from './SignInIcon'

export type QuickConnectDialogProps = {
  server: SavedServer
  onClose: () => void
  /** Signed in: the session is current. */
  onSuccess: () => void
  /** "Use name and password": the sign-in page's own name and password panel. */
  onUsePassword: () => void
  /** Quick Connect answered 401 (switched off on the server since the page asked). */
  onQuickConnectRejected?: () => void
}

/** How long "Signed in as …" stays before Home opens (designer, QC-States 4). */
const SIGNED_IN_MS = 1200

type State =
  | { kind: 'starting' }
  | { kind: 'waiting'; code: string }
  | { kind: 'expired'; code: string }
  | { kind: 'error'; message: string; detail: string | null }
  | { kind: 'signed_in'; name: string }

/**
 * Upstream: SwitchUserContent's Quick Connect dialog (code shown, polling every 5 s until another signed-in device
 * approves it). Web (owner, designer): the QR first, large and centred where a phone camera finds it, and the typed code
 * as a quiet second way under "or type a code"; the buttons are the boards' square text buttons; Jellyfin forgetting a
 * code (404 while polling) is "This code ran out" with New code as the main button and the QR faded; after the sign-in
 * the dialog says as whom before Home opens.
 */
export function QuickConnectDialog({ server, onClose, onSuccess, onUsePassword, onQuickConnectRejected }: QuickConnectDialogProps) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [state, setState] = useState<State>({ kind: 'starting' })
  const [run, setRun] = useState(0)
  const [failures, setFailures] = useState(0)
  const passwordRef = useRef<HTMLButtonElement>(null)
  const newCodeRef = useRef<HTMLButtonElement>(null)
  const latest = useRef({ onSuccess, onQuickConnectRejected, t, server })
  useEffect(() => {
    latest.current = { onSuccess, onQuickConnectRejected, t, server }
  })
  // how this screen shows on the phone: the same closed-list words our server uses for it
  const [device] = useState(() => deviceFromUserAgent(typeof navigator === 'undefined' ? '' : navigator.userAgent))

  // A code, then polling until a signed-in device approves it; a new run for New code. Keyed on the server's id and
  // address, not its object: the sign-in page refreshes the saved server while the dialog is open, and a new object must
  // not throw away a code a phone is approving (the same as PhoneFirst).
  useEffect(() => {
    const abort = new AbortController()
    const target = latest.current.server
    void (async () => {
      let code: string | null = null
      try {
        const req = await initiateQuickConnect(target)
        if (abort.signal.aborted) return
        code = req.code
        setState({ kind: 'waiting', code })
        const session = await waitForQuickConnect(target, req.secret, abort.signal)
        setState({ kind: 'signed_in', name: session.user.name ?? '' })
      } catch (err) {
        if (abort.signal.aborted || (err instanceof SessionError && err.kind === 'cancelled')) return
        const status = err instanceof SessionError ? err.status : null
        // Jellyfin forgets a request after its minutes: polling then answers 404 (upstream polls on and shows the raw error)
        if (status === 404 && code) {
          setState({ kind: 'expired', code })
          return
        }
        if (status === 401) latest.current.onQuickConnectRejected?.()
        setFailures((n) => n + 1)
        setState({ kind: 'error', message: latest.current.t('web_quick_connect_error'), detail: errorDetail(latest.current.t, err) })
      }
    })()
    return () => abort.abort()
  }, [server.id, server.url, run])

  // signed in: say as whom, then Home
  useEffect(() => {
    if (state.kind !== 'signed_in') return
    const timer = setTimeout(() => latest.current.onSuccess(), SIGNED_IN_MS)
    return () => clearTimeout(timer)
  }, [state.kind])

  // the main button takes focus when the code ran out
  useEffect(() => {
    if (state.kind === 'expired' || state.kind === 'error') newCodeRef.current?.focus({ preventScroll: true })
  }, [state.kind])

  const newCode = () => {
    setState({ kind: 'starting' })
    setRun((n) => n + 1)
  }

  if (state.kind === 'signed_in') {
    return (
      <Dialog open onClose={onClose} variant="basic" label={t('web_qc_title')} className={styles.dialog} phoneSheet={false}>
        <div className={styles.signedIn} role="status" data-quick-connect-signed-in>
          <SignInIcon name="check" size={36} strokeWidth={2.2} className={styles.check} />
          <p className={styles.signedInTitle}>{t('web_qc_signed_in_as', { name: state.name })}</p>
          <p className={styles.opening}>
            <CircularProgress size={16} />
            <span>{t('web_qc_opening')}</span>
          </p>
        </div>
      </Dialog>
    )
  }

  const code = state.kind === 'waiting' || state.kind === 'expired' ? state.code : null
  const expired = state.kind === 'expired'
  const broken = state.kind === 'error'
  return (
    <Dialog open onClose={onClose} variant="basic" label={t('web_qc_title')} className={styles.dialog} phoneSheet={false} initialFocus={() => passwordRef.current}>
      <div className={styles.inner} data-quick-connect-dialog>
        <header className={styles.head}>
          <h2 className={styles.title}>{t('web_qc_title')}</h2>
          <p className={styles.showsAs}>
            {t('web_qc_scan_device')}{' '}
            {/* page-language text from the closed list, isolated in the page's direction */}
            <bdi dir={i18n.dir(i18n.language)} className={styles.device} data-quick-connect-shows-as>
              {t('web_qc_popup_quoted', { text: qcDeviceLabel(t, device) })}
            </bdi>
          </p>
        </header>
        {/* the QR first, large and centred, where a phone camera finds it (owner; designer, boards QC-*, redrawn) */}
        <div className={styles.scan}>
          {/* no number is asked for a code that ran out: the QR fades and points at the plain page */}
          <QuickConnectQr
            code={state.kind === 'waiting' ? state.code : null}
            layout="dialog"
            dim={expired || broken}
            note={expired ? t('web_qc_expired') : undefined}
          />
        </div>
        <div className={styles.orType} aria-hidden="true">
          <span className={styles.rule} />
          <span className={styles.orWord}>{t('web_qc_or_type')}</span>
          <span className={styles.rule} />
        </div>
        {/* the typed code: the quiet second way */}
        <section className={styles.typed} aria-label={t('web_qc_or_type')}>
          <p className={styles.steps}>{t('web_qc_type_steps')}</p>
          {code ? (
            <QcCodeBoxes code={code} spent={expired} className={styles.codeBoxes} testId="quick-connect-code" />
          ) : (
            !broken && (
              <div className={styles.starting}>
                <CircularProgress size={24} label={t('loading')} />
              </div>
            )
          )}
          {state.kind === 'waiting' && (
            <p className={styles.waiting}>
              <CircularProgress size={14} />
              <span>
                {t('web_qc_waiting')} {t('web_qc_valid')}
              </span>
            </p>
          )}
          {/* said under the QR; screen readers hear it with the way on */}
          {expired && (
            <p className="visually-hidden" role="alert" data-quick-connect-expired>
              {t('web_qc_expired')} {t('web_qc_expired_hint')}
            </p>
          )}
          {broken && (
            <p className={styles.problem} role="alert" data-testid="login-error">
              <strong>{state.message}</strong>
              {state.detail && <span>{state.detail}</span>}
            </p>
          )}
          <button
            ref={newCodeRef}
            type="button"
            className={clsx(styles.newCode, (expired || broken) && styles.main)}
            onClick={newCode}
            disabled={state.kind === 'starting'}
            data-focusable
            data-quick-connect-new-code
          >
            <SignInIcon name="refresh" size={16} strokeWidth={2} />
            {t('web_qc_new_code')}
          </button>
          {broken && failures > 2 && (
            <button type="button" className={styles.link} onClick={() => void navigate(nav.debug())} data-focusable>
              {t('show_debug_info')}
            </button>
          )}
        </section>
        <footer className={styles.footer}>
          <button ref={passwordRef} type="button" className={styles.password} onClick={onUsePassword} data-focusable data-quick-connect-use-password>
            <SignInIcon name="key" size={18} strokeWidth={1.8} />
            {t('web_qc_use_password')}
          </button>
          <button type="button" className={styles.close} onClick={onClose} data-focusable data-quick-connect-close>
            {t('web_qc_close')}
          </button>
        </footer>
      </div>
    </Dialog>
  )
}
