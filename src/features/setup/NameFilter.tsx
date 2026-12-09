// The "Type a name" box on "Who's watching?" (shown from 12 people on): a square search field that narrows the circles as you type.
import { useTranslation } from 'react-i18next'
import type { Ref } from 'react'
import styles from './NameFilter.module.css'
import { SignInIcon } from './SignInIcon'

export type NameFilterProps = {
  value: string
  onChange: (value: string) => void
  ref?: Ref<HTMLInputElement>
}

export function NameFilter({ value, onChange, ref }: NameFilterProps) {
  const { t } = useTranslation()
  return (
    <label className={styles.field} data-name-filter>
      <SignInIcon name="search" size={18} className={styles.icon} />
      <input
        ref={ref}
        type="search"
        value={value}
        placeholder={t('web_login_find')}
        aria-label={t('web_login_find')}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        dir="auto"
        data-focusable
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Escape empties the box first; an empty box lets Escape through to the page.
          if (e.key === 'Escape' && value) {
            e.preventDefault()
            e.stopPropagation()
            onChange('')
          }
        }}
      />
    </label>
  )
}
