// The small dialogs of a user's page: choose channels or devices, set or remove the password (acts at once), and the access schedule (goes into the draft).
import type { AccessSchedule, DynamicDayOfWeek } from '@jellyfin/sdk/lib/generated-client/models'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from '../../../app/toast'
import { Switch } from '../../../ui/inputs/Switch'
import { ConfirmDialog } from '../../../ui/overlays/ConfirmDialog'
import { Dialog } from '../../../ui/overlays/Dialog'
import { useSetPassword } from '../api/users'
import { AdminButton } from '../ui/AdminButton'
import { CheckList, type CheckItem } from '../ui/CheckList'
import { RowAction } from '../ui/FormRow'
import { ADMIN_NOTICE_MS } from '../ui/notice'
import { Select } from '../ui/Select'
import { TextInput } from '../ui/TextInput'
import styles from './UserDialogs.module.css'
import { dayName, hourText } from './usersModel'

/** Pick some of a list, or "all" when `allLabel` is given. */
export function ChooseDialog(props: {
  open: boolean
  title: string
  allLabel?: string
  all: boolean
  items: readonly CheckItem[]
  chosen: readonly string[]
  empty: string
  onClose: () => void
  onDone: (all: boolean, chosen: string[]) => void
}) {
  return (
    <Dialog open={props.open} onClose={props.onClose} variant="basic" elevation={1} label={props.title}>
      {props.open && <ChooseForm {...props} />}
    </Dialog>
  )
}

function ChooseForm({ title, allLabel, all: all0, items, chosen: chosen0, empty, onClose, onDone }: Parameters<typeof ChooseDialog>[0]) {
  const { t } = useTranslation()
  const [all, setAll] = useState(all0)
  const [chosen, setChosen] = useState<string[]>([...chosen0])
  return (
    <div className={styles.dialog} data-admin-choose>
      <h2 className={styles.title}>{title}</h2>
      {allLabel && (
        <div className={styles.switchRow}>
          <span>{allLabel}</span>
          <Switch checked={all} onChange={setAll} label={allLabel} />
        </div>
      )}
      {!all && (items.length === 0 ? <p className={styles.help}>{empty}</p> : <CheckList items={items} value={chosen} onChange={setChosen} label={title} column className={styles.list} />)}
      <div className={styles.buttons}>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" onClick={() => onDone(all, chosen)}>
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
      <ConfirmDialog
        open={open}
        tone="danger"
        title={t('web_admin_user_remove_password_title', { p1: name })}
        body={t('web_admin_user_remove_password_body', { p1: name })}
        cancelLabel={t('web_admin_users_cancel')}
        confirmLabel={t('web_admin_user_remove')}
        onCancel={onClose}
        onConfirm={() => {
          onClose()
          setPassword.mutate('', { onSuccess: () => toast(t('web_admin_user_password_removed'), { durationMs: ADMIN_NOTICE_MS }) })
        }}
      />
    )
  }
  return (
    <Dialog open={open} onClose={onClose} variant="basic" elevation={1} label={t('web_admin_user_new_password_title', { p1: name })}>
      {open && (
        <PasswordForm
          name={name}
          busy={setPassword.isPending}
          onClose={onClose}
          onSave={(pw) =>
            setPassword.mutate(pw, {
              onSuccess: () => {
                onClose()
                toast(t('web_admin_user_password_saved'), { durationMs: ADMIN_NOTICE_MS })
              },
            })
          }
        />
      )}
    </Dialog>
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
        <TextInput value={a} onChange={setA} label={t('web_admin_user_new_password')} type="password" autoComplete="new-password" width={480} autoFocus />
      </label>
      <label className={styles.field}>
        <span className={styles.label}>{t('web_admin_user_repeat_password')}</span>
        <TextInput value={b} onChange={setB} label={t('web_admin_user_repeat_password')} type="password" autoComplete="new-password" width={480} invalid={differ} />
        {differ && <span className={styles.error}>{t('web_admin_user_passwords_differ')}</span>}
      </label>
      <div className={styles.buttons}>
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
/** Half hours from 00:00 to 24:00. */
const HOURS = Array.from({ length: 49 }, (_, i) => i / 2)

/** The access schedule: the hours listed with Remove, and a line to add more; Done puts it into the draft. */
export function ScheduleDialog({ open, name, value, onClose, onDone }: { open: boolean; name: string; value: readonly AccessSchedule[]; onClose: () => void; onDone: (next: AccessSchedule[]) => void }) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onClose={onClose} variant="basic" elevation={1} label={t('web_admin_user_schedule_title', { p1: name })}>
      {open && <ScheduleForm name={name} value={value} onClose={onClose} onDone={onDone} />}
    </Dialog>
  )
}

function ScheduleForm({ name, value, onClose, onDone }: { name: string; value: readonly AccessSchedule[]; onClose: () => void; onDone: (next: AccessSchedule[]) => void }) {
  const { t, i18n } = useTranslation()
  const [list, setList] = useState<AccessSchedule[]>(value.map((s) => ({ ...s })))
  const [day, setDay] = useState<DynamicDayOfWeek>('Everyday')
  const [from, setFrom] = useState(8)
  const [to, setTo] = useState(22)
  const bad = to <= from
  const hourOptions = HOURS.map((h) => ({ value: String(h), label: hourText(h) }))
  return (
    <div className={styles.dialog} data-admin-schedule>
      <h2 className={styles.title}>{t('web_admin_user_schedule_title', { p1: name })}</h2>
      {list.length === 0 ? (
        <p className={styles.help}>{t('web_admin_user_schedule_any')}</p>
      ) : (
        <ul className={styles.list}>
          {list.map((s, i) => (
            <li key={`${s.DayOfWeek}-${s.StartHour}-${i}`} className={styles.switchRow}>
              <span>
                {dayName(t, s.DayOfWeek, i18n.language)} · {hourText(s.StartHour ?? 0)}–{hourText(s.EndHour ?? 24)}
              </span>
              <RowAction danger onClick={() => setList((l) => l.filter((_, j) => j !== i))}>
                {t('web_admin_user_schedule_remove')}
              </RowAction>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.inline}>
        <label className={styles.field}>
          <span className={styles.label}>{t('web_admin_user_schedule_day')}</span>
          <Select value={day} onChange={(x) => setDay(x as DynamicDayOfWeek)} options={DAYS.map((d) => ({ value: d, label: dayName(t, d, i18n.language) }))} label={t('web_admin_user_schedule_day')} width={160} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('web_admin_user_schedule_from')}</span>
          <Select value={String(from)} onChange={(x) => setFrom(Number(x))} options={hourOptions} label={t('web_admin_user_schedule_from')} width={160} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{t('web_admin_user_schedule_to')}</span>
          <Select value={String(to)} onChange={(x) => setTo(Number(x))} options={hourOptions} label={t('web_admin_user_schedule_to')} width={160} />
        </label>
        <AdminButton kind="text" disabled={bad} onClick={() => setList((l) => [...l, { DayOfWeek: day, StartHour: from, EndHour: to }])}>
          {t('web_admin_user_schedule_add')}
        </AdminButton>
      </div>
      {bad && <p className={styles.error}>{t('web_admin_user_schedule_bad')}</p>}
      <div className={styles.buttons}>
        <AdminButton kind="text" onClick={onClose}>
          {t('web_admin_users_cancel')}
        </AdminButton>
        <AdminButton kind="primary" onClick={() => onDone(list)}>
          {t('web_admin_user_done')}
        </AdminButton>
      </div>
    </div>
  )
}
