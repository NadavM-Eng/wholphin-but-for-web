// The small dialogs of a user's page: choose channels or devices, set or remove the password (acts at once), and add access hours (goes into the draft).
import type { AccessSchedule, DynamicDayOfWeek } from '@jellyfin/sdk/lib/generated-client/models'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { notice } from '../ui/notices'
import { AdminConfirm } from '../ui/AdminConfirm'
import { useSetPassword } from '../api/users'
import { AdminButton } from '../ui/AdminButton'
import { CheckBox } from '../ui/CheckBox'
import { CheckList, type CheckItem } from '../ui/CheckList'
import { LineIcon } from '../ui/LineIcon'
import { Select } from '../ui/Select'
import { TimeField } from '../ui/TimeField'
import { TextInput } from '../ui/TextInput'
import styles from './UserDialogs.module.css'
import { dayName } from './usersModel'
import { AdminDialog } from '../ui/AdminDialog'

/** Pick some of a list (board S-Overview-Users): with `allLabel` an "All …" box (mixed when some are chosen) and a search; a count under the list; `intro` says what the choice does. */
export function ChooseDialog(props: {
  open: boolean
  title: string
  allLabel?: string
  all: boolean
  items: readonly CheckItem[]
  chosen: readonly string[]
  empty: string
  intro?: string
  searchLabel?: string
  onClose: () => void
  onDone: (all: boolean, chosen: string[]) => void
}) {
  return (
    <AdminDialog open={props.open} onClose={props.onClose} label={props.title} size="form">
      {props.open && <ChooseForm {...props} />}
    </AdminDialog>
  )
}

function ChooseForm({ title, allLabel, all: all0, items, chosen: chosen0, empty, intro, searchLabel, onClose, onDone }: Parameters<typeof ChooseDialog>[0]) {
  const { t } = useTranslation()
  const ids = items.map((i) => i.value)
  // "all" shows every item ticked; it ends when one is unticked
  const [chosen, setChosen] = useState<string[]>(all0 ? ids : chosen0.filter((c) => ids.includes(c)))
  const [query, setQuery] = useState('')
  const all = allLabel != null && items.length > 0 && chosen.length === items.length
  const q = query.trim().toLocaleLowerCase()
  const shown = q ? items.filter((i) => `${i.label} ${i.detail ?? ''}`.toLocaleLowerCase().includes(q)) : items
  return (
    <div className={styles.dialog} data-admin-choose>
      <h2 className={styles.title}>{title}</h2>
      {intro && <p className={styles.help}>{intro}</p>}
      {items.length === 0 ? (
        <p className={styles.help}>{empty}</p>
      ) : (
        <>
          {allLabel && (
            <CheckBox checked={all} mixed={!all && chosen.length > 0} onChange={() => setChosen(all ? [] : ids)} marker="all">
              {allLabel}
            </CheckBox>
          )}
          {allLabel && items.length > 6 && <TextInput value={query} onChange={setQuery} label={searchLabel ?? title} placeholder={searchLabel} width="full" name="search" />}
          <CheckList items={shown} value={chosen} onChange={setChosen} label={title} column className={styles.list} />
          {allLabel && <p className={styles.help}>{t('web_admin_user_chosen_count', { p1: chosen.length, p2: items.length })}</p>}
        </>
      )}
      <div className={styles.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" onClick={() => onDone(all, all ? [] : chosen)}>
          {t('web_admin_user_done')}
        </AdminButton>
      </div>
    </div>
  )
}

/** Set a new password (two fields that must match), or with `remove` confirm removing it. Both act at once. */
export function PasswordDialog({ open, userId, name, remove, onClose }: { open: boolean; userId: string; name: string; remove?: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const setPassword = useSetPassword(userId)
  if (remove) {
    return (
      <AdminConfirm
        open={open}
        tone="danger"
        title={t('web_admin_user_remove_password_title', { p1: name })}
        body={t('web_admin_user_remove_password_body', { p1: name })}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_user_remove_password_confirm')}
        onCancel={onClose}
        onConfirm={() => {
          onClose()
          setPassword.mutate('', { onSuccess: () => notice(t('web_admin_user_password_removed')) })
        }}
      />
    )
  }
  return (
    <AdminDialog open={open} onClose={onClose} label={t('web_admin_user_new_password_title', { p1: name })} size="normal">
      {open && (
        <PasswordForm
          name={name}
          busy={setPassword.isPending}
          onClose={onClose}
          onSave={(pw) =>
            setPassword.mutate(pw, {
              onSuccess: () => {
                onClose()
                notice(t('web_admin_user_password_saved'))
              },
            })
          }
        />
      )}
    </AdminDialog>
  )
}

function PasswordForm({ name, busy, onClose, onSave }: { name: string; busy: boolean; onClose: () => void; onSave: (pw: string) => void }) {
  const { t } = useTranslation()
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const differ = b !== '' && a !== b
  return (
    <form
      className={styles.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        if (a && a === b && !busy) onSave(a)
      }}
      data-admin-password
    >
      <h2 className={styles.title}>{t('web_admin_user_new_password_title', { p1: name })}</h2>
      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_user_new_password')}</span>
        <TextInput value={a} onChange={setA} label={t('web_admin_user_new_password')} type="password" autoComplete="new-password" width="full" autoFocus />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_user_repeat_password')}</span>
        <TextInput value={b} onChange={setB} label={t('web_admin_user_repeat_password')} type="password" autoComplete="new-password" width="full" invalid={differ} />
        {differ && (
          <span className={styles.error} role="alert">
            <LineIcon name="error" size={16} />
            {t('web_admin_user_passwords_differ')}
          </span>
        )}
      </label>
      <p className={styles.help}>{t('web_admin_user_password_help', { p1: name })}</p>
      <div className={styles.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={!a || a !== b || busy}>
          {t('web_admin_user_save_password')}
        </AdminButton>
      </div>
    </form>
  )
}

const DAYS: readonly DynamicDayOfWeek[] = ['Everyday', 'Weekday', 'Weekend', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Add access hours (board S-Overview-Users): days, from and to as our time fields; the hours already set are listed on the page with their own ×. */
export function AddHoursDialog({ open, name, onClose, onAdd }: { open: boolean; name: string; onClose: () => void; onAdd: (entry: AccessSchedule) => void }) {
  const { t } = useTranslation()
  return (
    <AdminDialog open={open} onClose={onClose} label={t('web_admin_user_add_hours_title')} size="normal">
      {open && <AddHoursForm name={name} onClose={onClose} onAdd={onAdd} />}
    </AdminDialog>
  )
}

function AddHoursForm({ name, onClose, onAdd }: { name: string; onClose: () => void; onAdd: (entry: AccessSchedule) => void }) {
  const { t, i18n } = useTranslation()
  const [day, setDay] = useState<DynamicDayOfWeek>('Weekday')
  const [from, setFrom] = useState(16)
  const [to, setTo] = useState(20)
  const bad = to <= from
  return (
    <form
      className={styles.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        if (!bad) onAdd({ DayOfWeek: day, StartHour: from, EndHour: to })
      }}
      data-admin-schedule
    >
      <h2 className={styles.title}>{t('web_admin_user_add_hours_title')}</h2>
      <div className={styles.field}>
        <span className={styles.label}>{t('web_admin_user_schedule_day')}</span>
        <Select value={day} onChange={(x) => setDay(x as DynamicDayOfWeek)} options={DAYS.map((d) => ({ value: d, label: dayName(t, d, i18n.language) }))} label={t('web_admin_user_schedule_day')} width={432} name="days" />
      </div>
      <div className={styles.inline}>
        <div className={styles.field}>
          <span className={styles.label}>{t('web_admin_user_schedule_from')}</span>
          <TimeField value={from} onChange={setFrom} label={t('web_admin_user_schedule_from')} to={23.5} name="from" />
        </div>
        <div className={styles.field}>
          <span className={styles.label}>{t('web_admin_user_schedule_to')}</span>
          <TimeField value={to} onChange={setTo} label={t('web_admin_user_schedule_to')} from={0.5} invalid={bad} name="to" />
        </div>
      </div>
      {bad ? (
        <p className={styles.error} role="alert">
          <LineIcon name="error" size={16} />
          {t('web_admin_user_schedule_bad')}
        </p>
      ) : (
        <p className={styles.help}>{t('web_admin_user_schedule_help', { p1: name })}</p>
      )}
      <div className={styles.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" disabled={bad} data-admin-schedule-add>
          {t('web_admin_user_schedule_add')}
        </AdminButton>
      </div>
    </form>
  )
}
