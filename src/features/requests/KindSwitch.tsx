// The All / Films / Shows switch beside the search field: three square buttons sharing their outlines, the chosen one on --c-secondary-container.
import clsx from 'clsx'
import { useTranslation } from 'react-i18next'
import cal from '../calendar/calendar.module.css'
import styles from './KindSwitch.module.css'

export type RequestKind = 'all' | 'movie' | 'tv'

const KINDS: { kind: RequestKind; key: string }[] = [
  { kind: 'all', key: 'web_request_kind_all' },
  { kind: 'movie', key: 'web_request_kind_films' },
  { kind: 'tv', key: 'web_request_kind_shows' },
]

export function KindSwitch({ value, onChange }: { value: RequestKind; onChange: (k: RequestKind) => void }) {
  const { t } = useTranslation()
  return (
    <div className={styles.switch} role="radiogroup" aria-label={KINDS.map((k) => t(k.key)).join(' / ')} data-request-kinds>
      {KINDS.map(({ kind, key }) => (
        <button
          key={kind}
          type="button"
          role="radio"
          aria-checked={value === kind}
          data-focusable
          data-request-kind={kind}
          className={clsx(cal.interactive, styles.button, value === kind && styles.on)}
          onClick={() => onChange(kind)}
        >
          {t(key)}
        </button>
      ))}
    </div>
  )
}
