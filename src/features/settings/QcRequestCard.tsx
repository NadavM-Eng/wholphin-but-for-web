// The "Someone wants to sign in as you" card: who it says it is (a closed label), when, maybe "on your home network", six boxes for the code shown on that device, the warning, Not me and Approve, and a countdown; it never shows a code itself.
import { getAuthenticationApi } from '@jellyfin/sdk/lib/utils/api/authentication-api'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { settleQcRequest } from '../../api/qcPopup/client'
import type { QcPendingRequest } from '../../api/qcPopup/types'
import { getSession } from '../../api/session'
import { QuickConnectIcon } from '../../app/shell/QuickConnectIcon'
import { CalButton } from '../calendar/CalButton'
import { SignInIcon } from '../setup/SignInIcon'
import { QC_CODE_LENGTH, QcCodeField } from './QcCodeField'
import styles from './QcRequestCard.module.css'
import { qcAskedAgo, qcDeviceLabel, qcTimeLeft } from './qcPopupText'

/** Wrong codes before the card closes as Not me (plan section 4). */
export const QC_MAX_TRIES = 3

export type QcRequestCardProps = {
  request: QcPendingRequest
  /** Approved (Jellyfin said yes) or Not me (pressed, or three wrong codes); with the pause's end when Not me started one. */
  onEnded: (how: 'approved' | 'notme', pausedUntil: number | null) => void
  /** The code's ten minutes are over. */
  onExpired: () => void
}

const statusOf = (err: unknown) => {
  const s = (err as { response?: { status?: unknown } } | null)?.response?.status
  return typeof s === 'number' ? s : null
}

/**
 * Number matching (plan section 3, security review 4): the person types the code the device in front of them shows,
 * so a stranger's request cannot be approved by a careless tap. Authorize goes to Jellyfin from this page with this
 * session's own token and its own user id (never an id that came with the request); Jellyfin decides, 404 = no match.
 * Layout: designer, boards QP-States, QP-Desktop, QP-Phone and their Hebrew twins, with the review of the first build.
 */
export function QcRequestCard({ request, onEnded, onExpired }: QcRequestCardProps) {
  const { t, i18n } = useTranslation()
  const ids = useId()
  const [code, setCode] = useState('')
  const [tries, setTries] = useState(0)
  const [problem, setProblem] = useState<null | 'no_match' | 'error'>(null)
  // the red boxes belong to the digits that were refused: typing new ones takes the red away (the words stay)
  const [refused, setRefused] = useState(false)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const field = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const expired = now >= request.expiresAt
  useEffect(() => {
    if (expired) onExpired()
  }, [expired, onExpired])

  /** After a refusal: the digits stay, selected, so the next ones typed replace them (designer). */
  const reselect = () =>
    requestAnimationFrame(() => {
      field.current?.focus({ preventScroll: true })
      field.current?.select()
    })

  const notMe = async () => {
    const s = getSession()
    setBusy(true)
    let pausedUntil: number | null = null
    try {
      if (s) pausedUntil = (await settleQcRequest(s.api.authorizationHeader, request.id, 'notme')).pausedUntil
    } catch {
      // the server will forget it at expiry; this page has closed it either way
    }
    onEnded('notme', pausedUntil)
  }

  const approve = async () => {
    const s = getSession()
    if (busy || !s || code.length !== QC_CODE_LENGTH) return
    setBusy(true)
    setProblem(null)
    setRefused(false)
    let ok = false
    try {
      const res = await getAuthenticationApi(s.api).authorizeQuickConnect({ code, userId: s.user.id })
      ok = res.data === true
    } catch (err) {
      const status = statusOf(err)
      // an unknown or expired code: Jellyfin answers 404 (a malformed one 400); anything else is not a wrong code
      if (status !== 404 && status !== 400) {
        setProblem('error')
        setBusy(false)
        reselect()
        return
      }
    }
    if (ok) {
      void settleQcRequest(s.api.authorizationHeader, request.id, 'approved').catch(() => undefined)
      onEnded('approved', null)
      return
    }
    const n = tries + 1
    setTries(n)
    if (n >= QC_MAX_TRIES) {
      await notMe()
      return
    }
    setProblem('no_match')
    setRefused(true)
    setBusy(false)
    reselect()
  }

  return (
    <section className={styles.card} role="dialog" aria-modal="false" aria-labelledby={`${ids}-title`} aria-describedby={`${ids}-facts`} data-qc-request>
      <div className={styles.head}>
        <span className={styles.icon}>
          <QuickConnectIcon size={20} />
        </span>
        <h2 className={styles.title} id={`${ids}-title`}>
          {t('web_qc_popup_title')}
        </h2>
        {/* board QP-States: a clock and the time left, compact so the title keeps one line; said in words to screen readers */}
        <span className={styles.ends} data-qc-request-ends title={t('web_qc_popup_ends', { time: qcTimeLeft(request.expiresAt, now) })}>
          <SignInIcon name="clock" size={14} strokeWidth={2} />
          <span aria-hidden="true">{qcTimeLeft(request.expiresAt, now)}</span>
          <span className="visually-hidden">{t('web_qc_popup_ends', { time: qcTimeLeft(request.expiresAt, now) })}</span>
        </span>
      </div>
      <div className={styles.facts} id={`${ids}-facts`} data-qc-request-facts>
        {/* the asking device's own claim (its User-Agent), so said as one; only words from the closed list (Q1) */}
        <p className={styles.says}>
          {t('web_qc_popup_says')}{' '}
          {/* the name is page-language text with Latin brand names in it: isolated in the page's direction, never forced
              left to right (designer); Hebrew quotes it with straight quotes, which read right in either direction */}
          <bdi dir={i18n.dir(i18n.language)} className={styles.device} data-qc-request-device>
            {t('web_qc_popup_quoted', { text: qcDeviceLabel(t, request.device) })}
          </bdi>
        </p>
        <p className={styles.when}>
          <span>{qcAskedAgo(request.askedAt, now, i18n.language)}</span>
          {request.home && (
            <>
              <span aria-hidden="true"> · </span>
              <span data-qc-request-home>{t('web_qc_popup_home')}</span>
            </>
          )}
        </p>
      </div>
      <div className={styles.rule} />
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault()
          void approve()
        }}
      >
        <p className={styles.ask}>{t('web_qc_popup_type')}</p>
        <QcCodeField
          ref={field}
          value={code}
          onChange={(v) => {
            setCode(v)
            setRefused(false)
            if (problem === 'error') setProblem(null)
          }}
          onSubmit={() => void approve()}
          label={t('web_qc_popup_code_label')}
          invalid={refused}
        />
        {problem && (
          <div className={styles.problem} role="alert" data-qc-request-problem={problem}>
            <p className={styles.problemText}>{problem === 'no_match' ? t('web_qc_popup_no_match') : t('web_qc_popup_error')}</p>
            {problem === 'no_match' && (
              <p className={styles.tries} data-qc-request-tries>
                {t('web_qc_popup_tries_left', { count: QC_MAX_TRIES - tries })}
              </p>
            )}
          </div>
        )}
        <p className={styles.warning}>{t('web_qc_popup_warning')}</p>
        <div className={styles.actions}>
          <CalButton disabled={busy} onClick={() => void notMe()} data-qc-request-not-me>
            {t('web_qc_popup_not_me')}
          </CalButton>
          <CalButton variant="filled" disabled={busy || code.length !== QC_CODE_LENGTH} onClick={() => void approve()} data-qc-request-approve>
            {t('web_qc_popup_approve')}
          </CalButton>
        </div>
      </form>
    </section>
  )
}
