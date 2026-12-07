// Add or edit a task's trigger (board M-Trigger): how it runs (every day, every week, on an interval, when the server starts), the day and time or the interval in our own fields, and an optional time after which the task is stopped.
import type { TaskTriggerInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdminButton } from '../ui/AdminButton'
import { AdminDialog } from '../ui/AdminDialog'
import { NumberField } from '../ui/NumberField'
import { Select } from '../ui/Select'
import { TimeField } from '../ui/TimeField'
import dialog from '../users/UserDialogs.module.css'
import { DAYS, fromDraft, INTERVAL_HOURS, type TriggerDraft, type TriggerKind, type WeekDay } from './maintenanceModel'

const KINDS: readonly TriggerKind[] = ['DailyTrigger', 'WeeklyTrigger', 'IntervalTrigger', 'StartupTrigger']
const FRESH: TriggerDraft = { kind: 'DailyTrigger', at: 3, day: 'Sunday', every: 24, stopAfter: null }

export function TriggerDialog({ open, initial, busy, onClose, onSave }: { open: boolean; initial: TriggerDraft | null; busy: boolean; onClose: () => void; onSave: (trigger: TaskTriggerInfo) => void }) {
  const { t } = useTranslation()
  return (
    <AdminDialog open={open} onClose={onClose} label={t(initial ? 'web_admin_maint_edit_trigger' : 'web_admin_maint_add_trigger_title')} busy={busy} size="normal">
      {open && <TriggerForm initial={initial} busy={busy} onClose={onClose} onSave={onSave} />}
    </AdminDialog>
  )
}

function TriggerForm({ initial, busy, onClose, onSave }: { initial: TriggerDraft | null; busy: boolean; onClose: () => void; onSave: (trigger: TaskTriggerInfo) => void }) {
  const { t } = useTranslation()
  const [d, setD] = useState<TriggerDraft>(initial ?? FRESH)
  const set = (patch: Partial<TriggerDraft>) => setD((x) => ({ ...x, ...patch }))
  const hoursLabel = (h: number) => (h < 1 ? t('web_admin_maint_every_minutes', { count: Math.round(h * 60) }) : t('web_admin_maint_every_hours', { count: h }))
  return (
    <form
      className={dialog.dialog}
      onSubmit={(e) => {
        e.preventDefault()
        onSave(fromDraft(d))
      }}
      data-admin-trigger-dialog
    >
      <h2 className={dialog.title}>{t(initial ? 'web_admin_maint_edit_trigger' : 'web_admin_maint_add_trigger_title')}</h2>
      <div className={dialog.field}>
        <span className={dialog.label}>{t('web_admin_maint_runs')}</span>
        <Select value={d.kind} onChange={(v) => set({ kind: v as TriggerKind })} options={KINDS.map((k) => ({ value: k, label: t(`web_admin_maint_kind_${k}`) }))} label={t('web_admin_maint_runs')} width={432} name="trigger-kind" />
      </div>
      {(d.kind === 'DailyTrigger' || d.kind === 'WeeklyTrigger') && (
        <div className={dialog.inline}>
          {d.kind === 'WeeklyTrigger' && (
            <div className={dialog.field}>
              <span className={dialog.label}>{t('web_admin_maint_on')}</span>
              <Select value={d.day} onChange={(v) => set({ day: v as WeekDay })} options={DAYS.map((day) => ({ value: day, label: t(`web_admin_maint_day_${day}`) }))} label={t('web_admin_maint_on')} width={200} name="trigger-day" />
            </div>
          )}
          <div className={dialog.field}>
            <span className={dialog.label}>{t('web_admin_maint_at')}</span>
            <TimeField value={d.at} onChange={(at) => set({ at })} label={t('web_admin_maint_at')} to={23.5} name="trigger-at" />
          </div>
        </div>
      )}
      {d.kind === 'IntervalTrigger' && (
        <div className={dialog.field}>
          <span className={dialog.label}>{t('web_admin_maint_every')}</span>
          <Select value={String(d.every)} onChange={(v) => set({ every: Number(v) })} options={INTERVAL_HOURS.map((h) => ({ value: String(h), label: hoursLabel(h) }))} label={t('web_admin_maint_every')} width={200} name="trigger-every" />
        </div>
      )}
      {d.kind !== 'StartupTrigger' && (
        <div className={dialog.field}>
          <span className={dialog.label}>{t('web_admin_maint_stop_after')}</span>
          <NumberField value={d.stopAfter} onChange={(n) => set({ stopAfter: n && n > 0 ? n : null })} label={t('web_admin_maint_stop_after')} min={1} max={24} integer unit={t('web_admin_maint_hours_unit')} placeholder="—" />
          <span className={dialog.help}>{t('web_admin_maint_stop_after_help')}</span>
        </div>
      )}
      <div className={dialog.buttons} data-admin-dialog-buttons>
        <AdminButton kind="text" onClick={onClose} disabled={busy}>
          {t('web_admin_api_cancel')}
        </AdminButton>
        <AdminButton kind="primary" type="submit" loading={busy} data-admin-trigger-save>
          {t(initial ? 'web_admin_kit_save' : 'web_admin_maint_add_trigger')}
        </AdminButton>
      </div>
    </form>
  )
}
