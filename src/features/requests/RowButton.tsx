// The one button of a row, chosen by its status: Request (a two-item menu when 4K may be asked for too), Choose seasons, Request more seasons, Cancel request, Play, the disabled "Requested" after a press, or a disabled Request with a bubble saying why.
import clsx from 'clsx'
import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CalButton } from '../calendar/CalButton'
import { CalIcon } from '../calendar/CalIcon'
import cal from '../calendar/calendar.module.css'
import { CalPopover } from '../calendar/CalPopover'
import req from './requests.module.css'
import type { RowAction } from './requestStatus'
import { useRequestsUi } from './requestsUi'
import styles from './RowButton.module.css'

export type RowButtonProps = {
  action: RowAction
  /** Just requested from this page: a disabled "Requested". */
  sent?: boolean
  busy?: boolean
  onRequest: (is4k: boolean) => void
  onSeasons: () => void
  onCancel: () => void
  onPlay: () => void
}

/** A disabled button with our own bubble (never the browser's tooltip) saying why. */
function WithReason({ reason, children }: { reason: string; children: (describedBy: string) => ReactNode }) {
  const id = useId()
  return (
    <span className={styles.reasonWrap}>
      {children(id)}
      <span id={id} role="tooltip" className={styles.reason}>
        {reason}
      </span>
    </span>
  )
}

export function RowButton({ action, sent, busy, onRequest, onSeasons, onCancel, onPlay }: RowButtonProps) {
  const { t } = useTranslation()
  const ui = useRequestsUi()
  // the Request button the 4K menu hangs from, while the menu is open
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null)
  const menu = menuAt != null
  const size = 40

  if (sent)
    return (
      <CalButton size={size} disabled icon={<CalIcon name="check" size={16} strokeWidth={2.4} />} data-request-action="sent">
        {t('web_request_requested_btn')}
      </CalButton>
    )

  const blocked = (action === 'request' && ui.blocked.movie) || ((action === 'chooseSeasons' || action === 'requestMore') && ui.blocked.tv) || null
  // browse only (server mode): every Request / Choose seasons button asks for access instead (board RQ-No-Permission)
  if (blocked && ui.askAccess)
    return (
      <CalButton size={size} icon={<CalIcon name="key" size={16} />} onClick={ui.askAccess} aria-haspopup="dialog" data-request-action="askAccess">
        {t('web_request_access_ask')}
      </CalButton>
    )
  if (blocked)
    return (
      <WithReason reason={blocked}>
        {(id) => (
          <CalButton
            size={size}
            disabled
            icon={action === 'request' ? <CalIcon name="request" size={16} /> : undefined}
            data-request-action={action ?? ''}
            aria-describedby={id}
          >
            {action === 'request' ? t('web_request_request') : action === 'chooseSeasons' ? t('web_request_request_show') : t('web_request_request_more')}
          </CalButton>
        )}
      </WithReason>
    )

  switch (action) {
    case 'request': {
      const both = ui.film.normal && ui.film.fourK
      if (!both)
        return (
          <CalButton size={size} disabled={busy} icon={<CalIcon name="request" size={16} />} onClick={() => onRequest(!ui.film.normal)} data-request-action="request">
            {t('web_request_request')}
          </CalButton>
        )
      return (
        <>
          <CalButton
            size={size}
            disabled={busy}
            open={menu}
            aria-haspopup="menu"
            icon={<CalIcon name="request" size={16} />}
            onClick={(e) => setMenuAt(menu ? null : e.currentTarget)}
            data-request-action="request"
          >
            <span className={styles.withEnd}>
              {t('web_request_request')}
              <CalIcon name={menu ? 'chevronUp' : 'chevronDown'} size={16} />
            </span>
          </CalButton>
          <CalPopover open={menu} anchor={menuAt} onClose={() => setMenuAt(null)} align="end" role="menu" listKeys className={req.req} label={t('web_request_request')}>
            <div className={styles.menu}>
              {[false, true].map((fourK) => (
                <button
                  key={String(fourK)}
                  type="button"
                  role="menuitem"
                  data-focusable
                  data-request-menu={fourK ? '4k' : 'normal'}
                  className={clsx(cal.interactive, styles.menuItem)}
                  onClick={() => {
                    setMenuAt(null)
                    onRequest(fourK)
                  }}
                >
                  {fourK ? t('web_request_request_4k') : t('web_request_request')}
                </button>
              ))}
            </div>
          </CalPopover>
        </>
      )
    }
    case 'chooseSeasons':
      return (
        <CalButton size={size} disabled={busy} onClick={onSeasons} aria-haspopup="dialog" data-request-action="chooseSeasons">
          <span className={styles.withEnd}>
            {t('web_request_request_show')}
            <span className={cal.mirror}>
              <CalIcon name="chevronEnd" size={16} />
            </span>
          </span>
        </CalButton>
      )
    case 'requestMore':
      return (
        <CalButton size={size} disabled={busy} onClick={onSeasons} aria-haspopup="dialog" data-request-action="requestMore">
          {t('web_request_request_more')}
        </CalButton>
      )
    case 'cancel':
      return (
        <CalButton size={size} disabled={busy} onClick={onCancel} data-request-action="cancel">
          {t('web_request_cancel_request')}
        </CalButton>
      )
    case 'play':
      return (
        <CalButton size={size} icon={<CalIcon name="play" size={16} />} onClick={onPlay} data-request-action="play">
          {t('web_request_play')}
        </CalButton>
      )
    default:
      return null
  }
}

