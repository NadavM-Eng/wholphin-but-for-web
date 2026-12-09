import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ListItem } from '../../ui'
import { contextMenuPoint } from '../../ui/lib/contextMenu'
import styles from './Preference.module.css'
import { PrefMoreButton } from './PrefMoreButton'
import { usePrefRowExtras } from './PrefRowContext'

export type ClickPreferenceProps = {
  id: string
  title: ReactNode
  summary?: ReactNode
  onClick?: () => void
  /**
   * Upstream onLongClick: right-click, the Menu key, or a touch long-press. The ListItem times the touch press
   * itself (src/ui/lib/useLongPress.ts: iOS sends no contextmenu) and swallows the click of the release.
   */
  onLongClick?: () => void
  trailing?: ReactNode
  leading?: ReactNode
  disabled?: boolean
  titleClassName?: string
}

/**
 * `ClickPreference` (ClickPreference.kt): tv ListItem, headline titleSmall, supporting bodySmall. Web: inside a
 * Settings row frame (PrefRowFrame) it adds the title's mark, "· only on this device" after the summary, and the
 * row's menu: right-click, Menu key, long-press and a "more" button at the end (board ST-App-Rows).
 */
export function ClickPreference({
  id,
  title,
  summary,
  onClick,
  onLongClick,
  trailing,
  leading,
  disabled,
  titleClassName,
}: ClickPreferenceProps) {
  const { t } = useTranslation()
  const extras = usePrefRowExtras()
  const rowMenu = onLongClick ? null : extras?.openMenu
  const fullSummary = summary || extras?.summarySuffix ? (
    <span className={styles.summary}>
      {summary}
      {extras?.summarySuffix}
    </span>
  ) : undefined
  return (
    <div className={rowMenu ? `${styles.row} ${styles.withMore}` : styles.row} data-pref-id={id}>
      <ListItem
        className={styles.item}
        headline={
          <span className={titleClassName ?? styles.title}>
            {title}
            {extras?.mark}
          </span>
        }
        supporting={fullSummary}
        trailing={trailing}
        leading={leading}
        disabled={disabled}
        onClick={() => onClick?.()}
        onContextMenu={
          onLongClick || rowMenu
            ? (e) => {
                e.preventDefault()
                if (onLongClick) onLongClick()
                else rowMenu?.(contextMenuPoint(e))
              }
            : undefined
        }
      />
      {rowMenu && <PrefMoreButton label={t('web_pref_more', { p1: typeof title === 'string' ? title : '' })} onOpen={() => rowMenu(null)} />}
    </div>
  )
}
