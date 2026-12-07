// One setting line of a design D panel: the label (a gold dot when it has an unsaved change) on the start side, the control on the end side; `indent` for a setting under another.
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '../../../ui/inputs/Switch'
import styles from './FormRow.module.css'

export type FormRowProps = {
  label: ReactNode
  /** A quiet line under the label. */
  help?: ReactNode
  children?: ReactNode
  changed?: boolean
  indent?: boolean
  /** `label` makes a click on the text reach the single control; `div` for rows with several controls. */
  as?: 'label' | 'div'
  /** Marker for tests (`data-admin-field`). */
  field?: string
  className?: string
  /** What is wrong with the value (K-Controls): a red line under the control; Save waits until it is fixed. */
  error?: string | null
}

export function FormRow({ label, help, children, changed, indent, as = 'div', field, className, error }: FormRowProps) {
  const { t } = useTranslation()
  const Tag = as
  return (
    <Tag className={clsx(styles.row, indent && styles.indent, className)} data-admin-field={field} data-admin-row>
      <span className={styles.text}>
        <span className={styles.label}>
          {label}
          {changed && <span className={styles.dot} role="img" aria-label={t('web_admin_kit_unsaved_label')} />}
        </span>
        {help && <span className={styles.help}>{help}</span>}
      </span>
      {children != null && <span className={styles.control}>{children}</span>}
      {error && (
        <span className={styles.error} role="alert" data-admin-field-error>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M9 9l6 6M15 9l-6 6" />
          </svg>
          {error}
        </span>
      )}
    </Tag>
  )
}

/** A row whose control is a switch; the whole line toggles it. */
export function SwitchRow({
  label,
  checked,
  onChange,
  changed,
  indent,
  disabled,
  help,
  field,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  changed?: boolean
  indent?: boolean
  disabled?: boolean
  help?: ReactNode
  field?: string
}) {
  return (
    <FormRow label={label} help={help} changed={changed} indent={indent} field={field}>
      <Switch checked={checked} onChange={onChange} label={label} disabled={disabled} />
    </FormRow>
  )
}

/** Quiet text actions at a row's end ("Set new", "Remove", "Choose"): primary colour, error colour for `danger`. */
export function RowAction({ children, onClick, danger, disabled, name }: { children: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean; name?: string }) {
  return (
    <button type="button" className={clsx(styles.action, danger && styles.danger)} onClick={onClick} disabled={disabled} data-focusable data-admin-row-action={name}>
      {children}
    </button>
  )
}

/** The quiet value text before row actions ("Set", "All channels"). */
export function RowValue({ children }: { children: ReactNode }) {
  return (
    <span className={styles.value} dir="auto">
      {children}
    </span>
  )
}
