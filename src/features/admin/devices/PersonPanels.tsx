// Under one person's activity (board P-Activity-person): their plays per day, the devices they use (to the device list) and how often they signed in (to their user page).
import { BlockEmpty } from '../overview/BlockStates'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import { deviceName } from '../api/activity'
import { useSessions } from '../api/queries'
import { useUserDevices } from '../api/users'
import { relativeTime } from '../overview/overviewModel'
import { normaliseId } from '../overview/statsModel'
import { Panel } from '../ui/Panel'
import { playsPerDay, type ActivityEvent } from './activityModel'
import styles from './Devices.module.css'

/** Days the bars cover at most (a 90-day period shows its last 30). */
const MAX_BARS = 30
/** Devices listed in the panel. */
const DEVICE_ROWS = 4

export function PersonPanels({ userId, name, events, days, now }: { userId: string; name: string; events: readonly ActivityEvent[]; days: number; now: number }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const bars = playsPerDay(events, Math.min(Math.max(days, 7), MAX_BARS), now)
  const max = Math.max(1, ...bars.map((b) => b.count))
  const devices = useUserDevices(userId)
  const sessions = useSessions()
  const activeDevices = new Set((sessions.data ?? []).filter((s) => normaliseId(s.UserId) === userId).map((s) => s.DeviceId))
  const signIns = events.filter((e) => e.kind === 'signin').length
  const short = bars.length <= 7
  const dayFmt = new Intl.DateTimeFormat(lang, short ? { weekday: 'short' } : { month: 'short', day: 'numeric' })
  // in use now first, in a fixed order; then by last use
  const list = [...(devices.data ?? [])].sort((a, b) => {
    const aa = activeDevices.has(a.Id)
    const ab = activeDevices.has(b.Id)
    if (aa !== ab) return aa ? -1 : 1
    if (aa) return deviceName(a).localeCompare(deviceName(b)) || ((a.Id ?? '') < (b.Id ?? '') ? -1 : 1)
    return Date.parse(b.DateLastActivity ?? '') - Date.parse(a.DateLastActivity ?? '') || 0
  })
  return (
    <div className={styles.personPanels}>
      <Panel name="person-days" title={t('web_admin_devices_plays_per_day')} end={<span className={styles.muted}>{days === 1 ? t('web_admin_devices_period_days', { count: bars.length }) : t('web_admin_devices_period_days', { count: Math.min(Math.max(days, 7), MAX_BARS) })}</span>}>
        <div className={styles.bars} role="img" aria-label={bars.map((b) => `${dayFmt.format(b.start)}: ${b.count}`).join(', ')} data-admin-person-days>
          {bars.map((b, i) => (
            <span key={b.start} className={styles.barCol} data-tip-title={dayFmt.format(b.start)} data-tip={t('web_admin_devices_day_plays', { count: b.count })} data-tip-arrow="none">
              <span className={styles.barTrack}>
                <span className={styles.bar} style={{ blockSize: `${(b.count / max) * 100}%` }} data-empty={b.count === 0 || undefined} />
              </span>
              <span className={styles.barLabel}>{short || i === 0 || i === bars.length - 1 ? dayFmt.format(b.start) : ''}</span>
            </span>
          ))}
        </div>
      </Panel>
      <Panel
        id="person-devices"
        name="person-devices"
        title={t('web_admin_devices_persons_devices', { p1: name })}
        end={
          <Link to={`${nav.admin.devices()}?user=${userId}`} className={styles.headLink} data-focusable>
            {t('web_admin_devices_all_devices')}
          </Link>
        }
      >
        {list.length === 0 ? (
          <BlockEmpty text={t('web_admin_devices_no_devices')} />
        ) : (
          <ul className={styles.miniList}>
            {list.slice(0, DEVICE_ROWS).map((d) => (
              <li key={d.Id} className={styles.miniRow} data-admin-row>
                <Link to={nav.admin.device(d.Id ?? '')} className={styles.miniName} data-focusable>
                  <span className={styles.strong} dir="auto">
                    {deviceName(d)}
                  </span>
                  {d.AppName && <span className={styles.muted}> · {d.AppName}</span>}
                </Link>
                <span className={activeDevices.has(d.Id) ? styles.active : styles.muted}>{activeDevices.has(d.Id) ? t('web_admin_devices_active_now') : (relativeTime(d.DateLastActivity, now, lang) ?? '–')}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        name="person-signins"
        title={t('web_admin_devices_signins')}
        end={
          <Link to={nav.admin.user(userId)} className={styles.headLink} data-focusable>
            {t('web_admin_devices_user_page')}
          </Link>
        }
      >
        <ul className={styles.miniList}>
          <li className={styles.miniRow} data-admin-row>
            <span>{t('web_admin_devices_signed_in')}</span>
            <span className={styles.muted}>{t('web_admin_devices_times', { count: signIns })}</span>
          </li>
        </ul>
      </Panel>
    </div>
  )
}
