// "Transcoding" in Now playing: a button with the converted parts under it (or, `inline`, after it on the same line); the full reasons (sentence + Part/Reason table) float under it after a 0.3 s hover, on keyboard focus, or by click/tap; Escape closes.
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { NowPlayingTranscode } from '../api/nowPlaying'
import styles from './Overview.module.css'
import { convertedParts, reasonRows } from './overviewModel'

/** Hover intent before the panel opens, and the grace period that lets the pointer move onto it (mockup A2). */
const SHOW_MS = 300
const HIDE_MS = 200

export function TranscodeMethod({ transcode, inline = false }: { transcode: NowPlayingTranscode; inline?: boolean }) {
  const { t } = useTranslation()
  const panelId = useId()
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const [pinned, setPinned] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const shown = hover || focus || pinned

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const enter = () => {
    window.clearTimeout(timer.current)
    if (!hover) timer.current = window.setTimeout(() => setHover(true), SHOW_MS)
  }
  const leave = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setHover(false), HIDE_MS)
  }
  const close = () => {
    window.clearTimeout(timer.current)
    setHover(false)
    setFocus(false)
    setPinned(false)
  }

  const parts = convertedParts(transcode)
    .map((p) => t(`web_admin_overview_part_${p}`))
    .join(', ')
  const reasons = reasonRows(transcode.reasons)
  const how = (direct: boolean | null) => t(direct ? 'web_admin_overview_copied' : 'web_admin_overview_converted')
  const size = transcode.height ? `${transcode.height}p` : null
  const summary = size
    ? t('web_admin_overview_convert_summary_size', { p1: how(transcode.isVideoDirect), p2: how(transcode.isAudioDirect), p3: size })
    : t('web_admin_overview_convert_summary', { p1: how(transcode.isVideoDirect), p2: how(transcode.isAudioDirect) })

  return (
    <span className={inline ? styles.methodInline : styles.methodBlock}>
      <button
        type="button"
        className={inline ? styles.transcodeInline : styles.transcode}
        aria-expanded={shown}
        aria-controls={shown ? panelId : undefined}
        onPointerEnter={(e) => e.pointerType === 'mouse' && enter()}
        onPointerLeave={(e) => e.pointerType === 'mouse' && leave()}
        // keyboard focus opens it; a click focuses too, so the click alone decides there (pinned)
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setFocus(true)}
        onBlur={() => {
          setFocus(false)
          setPinned(false)
        }}
        onKeyDown={(e) => {
          // Escape closes the panel only (the app's Back key handler skips a handled key)
          if (e.key === 'Escape' && shown) {
            e.preventDefault()
            e.stopPropagation()
            close()
          }
        }}
        onClick={() => {
          window.clearTimeout(timer.current)
          if (shown) close()
          else setPinned(true)
        }}
        data-admin-transcode
        data-focusable
      >
        {inline ? (
          <span className={styles.transcodeWord}>{t('web_admin_overview_method_transcode')}</span>
        ) : (
          <>
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.transcodeText}>
              <span className={styles.transcodeWord}>{t('web_admin_overview_method_transcode')}</span>
              {parts && (
                <span className={`${styles.muted} ${styles.ellipsis}`} dir="auto">
                  {parts}
                </span>
              )}
            </span>
          </>
        )}
      </button>
      {inline && parts && (
        <span className={styles.muted} dir="auto">
          {' · '}
          {parts}
        </span>
      )}
      {shown && (
        <div
          id={panelId}
          className={styles.reasons}
          role="region"
          aria-label={t('web_admin_overview_reasons')}
          onPointerEnter={() => window.clearTimeout(timer.current)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && leave()}
          data-admin-reasons
        >
          <p>{summary}</p>
          {reasons.length === 0 ? (
            <p className={styles.muted}>{t('web_admin_overview_reasons_none')}</p>
          ) : (
            <table className={styles.reasonTable}>
              <thead>
                <tr>
                  <th scope="col">{t('web_admin_overview_reasons_column_part')}</th>
                  <th scope="col">{t('web_admin_overview_reasons_column_why')}</th>
                </tr>
              </thead>
              <tbody>
                {reasons.map((r) => (
                  <tr key={r.reason}>
                    <td>{t(`web_admin_overview_part_${r.part}`)}</td>
                    <td>{r.textKey ? t(r.textKey) : r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </span>
  )
}
