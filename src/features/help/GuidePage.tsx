// /help/:guideId?step=n: one guide, a step at a time, as on the designer's GD boards: the guide name and Close, "Step i of n" with a progress bar, the picture with the spot lit, one sentence, big Back and Next (also the arrow keys and a sideways swipe).
import clsx from 'clsx'
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { nav } from '../../app/nav'
import { lastInput } from '../../ui'
import { guideById, guideReady, pictureLanguage, shotFor, visibleSteps } from './guides'
import styles from './GuidePage.module.css'
import { HelpIcon } from './HelpIcon'
import { useHelpTexts } from './helpTexts'
import { StepPicture } from './StepPicture'

/** A sideways finger move longer than this (CSS px), and wider than tall, turns the page. */
const SWIPE_PX = 48

export default function GuidePage() {
  const { t, i18n } = useTranslation()
  const ready = useHelpTexts()
  const navigate = useNavigate()
  const { guideId } = useParams()
  const [params] = useSearchParams()
  const fromSignIn = params.get('from') === 'signin'
  const guide = guideById(guideId)
  const steps = guide ? visibleSteps(guide, { fromSignIn }) : []
  const count = steps.length
  const index = Math.min(Math.max(Number(params.get('step') ?? 1) || 1, 1), Math.max(count, 1)) - 1
  const rtl = i18n.dir() === 'rtl'
  const nextRef = useRef<HTMLButtonElement>(null)
  const list = nav.help(fromSignIn)

  const go = (i: number) => {
    if (!guide) return
    // steps replace each other in the history: Back leaves the guide
    if (i >= count) void navigate(list)
    else if (i >= 0) void navigate(nav.helpGuide(guide.id, i + 1, fromSignIn), { replace: true })
  }

  // arrows turn the pages in the reading direction; Escape closes the guide
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
      const backward = rtl ? 'ArrowRight' : 'ArrowLeft'
      if (e.key === forward && index < count - 1) go(index + 1)
      else if (e.key === backward && index > 0) go(index - 1)
      else if (e.key === 'Escape') void navigate(list)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // a remote or keyboard starts on Next on every step (a finger or mouse gets no focus ring)
  useEffect(() => {
    if (ready && lastInput() === 'keyboard') nextRef.current?.focus({ preventScroll: true })
  }, [ready, index])

  const down = useRef<{ x: number; y: number } | null>(null)
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType !== 'mouse') down.current = { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: ReactPointerEvent) => {
    const d = down.current
    down.current = null
    if (!d) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(e.clientY - d.y)) return
    // the next page comes from the reading direction's end: a finger moving toward the start turns forward
    const forward = rtl ? dx > 0 : dx < 0
    go(forward ? index + 1 : index - 1)
  }

  if (!ready) return null
  if (!guide || !guideReady(guide, i18n.language)) {
    return (
      <div className={styles.page} data-help-guide="missing">
        <p className={styles.sentence}>{t('web_help_not_found')}</p>
        <Link className={styles.allGuides} to={list} data-focusable>
          {t('web_help_all_guides')}
        </Link>
      </div>
    )
  }
  const step = steps[index]!
  const last = index === count - 1
  const picture = shotFor(step.shot, pictureLanguage(guide, i18n.language))

  return (
    <div className={styles.backdrop}>
      <div className={styles.page} data-help-guide={guide.id} data-help-step={index + 1} role="dialog" aria-label={t(guide.title)}>
        <header className={styles.head}>
          <h1 className={styles.title}>{t(guide.title)}</h1>
          <Link className={styles.close} to={list} aria-label={t('web_help_close')} data-focusable data-help-close>
            <HelpIcon name="close" size={24} strokeWidth={2.2} />
          </Link>
        </header>
        <div className={styles.progress}>
          <p className={styles.counter} aria-live="polite">
            {step.label ? t(step.label) : t('web_help_step_of', { n: index + 1, count })}
          </p>
          <div className={styles.segments} aria-hidden="true">
            {steps.map((s, j) => (
              <span key={s.shot} className={clsx(styles.segment, j <= index && styles.done)} />
            ))}
          </div>
        </div>
        <div className={styles.body}>
          <div className={styles.stage} onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={() => (down.current = null)}>
            {step.device && (
              <span className={clsx(styles.device, step.device === 'tv' && styles.tv)} data-help-device={step.device}>
                <HelpIcon name={step.device === 'tv' ? 'tv' : 'phone'} size={18} />
                {t(step.device === 'tv' ? 'web_help_on_tv' : 'web_help_on_phone')}
              </span>
            )}
            <StepPicture shot={picture} alt={t(step.text).replace(/<\/?bdi>/g, '')} />
          </div>
          <div className={styles.words}>
            <p className={styles.sentence} data-help-sentence>
              <Trans i18nKey={step.text} components={{ bdi: <bdi /> }} />
            </p>
            <div className={styles.buttons}>
              {index > 0 && (
                <button type="button" className={styles.back} onClick={() => go(index - 1)} data-focusable data-help-back>
                  <HelpIcon name="back" size={22} />
                  {t('web_help_back')}
                </button>
              )}
              <button ref={nextRef} type="button" className={styles.next} onClick={() => go(index + 1)} data-focusable data-focus-default data-help-next>
                {last ? (
                  <>
                    {t('web_help_done')}
                    <HelpIcon name="check" size={24} strokeWidth={2.6} />
                  </>
                ) : (
                  <>
                    {t('web_help_next')}
                    <HelpIcon name="forward" size={22} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
