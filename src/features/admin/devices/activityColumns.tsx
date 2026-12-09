// The columns of the activity tables (the log, one person's plays, one device's plays): date, time, who, event, item (linked), how far (with its bar), time watched, method, device (linked), client, IP and details, each with what it sorts by.
import type { SessionInfoDto } from '@jellyfin/sdk/lib/generated-client/models'
import type { TFunction } from 'i18next'
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { nav } from '../../../app/nav'
import type { ItemDetails } from '../api/activity'
import { Avatar } from '../ui/Avatar'
import type { TableColumn } from '../ui/DataTable'
import { deviceKey, howFar, type ActivityEvent, type HowFar } from './activityModel'
import styles from './Devices.module.css'
import { personActivity } from './useActivityParams'

export interface RowContext {
  details: Map<string, ItemDetails> | undefined
  names: Map<string, string>
  /** Device page of a plugin play, by `deviceKey`. */
  deviceIds: Map<string, string>
  /** The session still playing this event's item, for the newest play of each person and item. */
  playing: Map<string, SessionInfoDto>
  lang: string
  days: number
  now: number
}

/** "Orbital Drift · S1 E4 · Salvage Rights", the item's name, the plugin's text, or null. */
export function playTitle(e: ActivityEvent, d: ItemDetails | undefined): string | null {
  if (d) {
    if (d.type === 'Episode' && d.seriesName) {
      const se = d.season != null && d.episode != null ? `S${d.season} E${d.episode}` : null
      return [d.seriesName, se, d.name].filter(Boolean).join(' · ')
    }
    return d.name
  }
  return e.text
}

const playKey = (e: ActivityEvent) => `${e.userId}:${e.itemId}`

function farOf(e: ActivityEvent, ctx: RowContext): HowFar {
  const s = ctx.playing.get(playKey(e))
  const d = e.itemId ? ctx.details?.get(e.itemId) : undefined
  return howFar(e.seconds, d?.runtimeTicks ?? s?.NowPlayingItem?.RunTimeTicks, s ? { positionTicks: s.PlayState?.PositionTicks } : undefined)
}

const farShare = (far: HowFar) => (far?.state === 'playing' || far?.state === 'part' ? far.share : far?.state === 'finished' ? 1 : null)

/** The address in the server's note ("IP address: 192.0.2.10"). */
export function ipOf(note: string | null): string | null {
  const m = /\b(\d{1,3}(?:\.\d{1,3}){3})\b|((?:[0-9a-f]{1,4}:){2,}[0-9a-f:]*)/i.exec(note ?? '')
  return m ? (m[1] ?? m[2] ?? null) : null
}

/** "Today", "Yesterday", else "Dec 3, 2026". */
export function dateLabel(ms: number, now: number, lang: string, t: TFunction): string {
  const d = new Date(now)
  const today = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  if (ms >= today) return t('web_admin_devices_today')
  if (ms >= new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime()) return t('web_admin_devices_yesterday')
  // the year only when it is not this year, as every admin date (ui/adminWhen)
  return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', ...(new Date(ms).getFullYear() === d.getFullYear() ? {} : { year: 'numeric' }) }).format(ms)
}

function KindIcon({ kind }: { kind: ActivityEvent['kind'] }) {
  const paths: Record<ActivityEvent['kind'], ReactNode> = {
    play: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M10 8.5l5 3.5-5 3.5z" />
      </>
    ),
    signin: <path d="M10 7l5 5-5 5M15 12H3M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" />,
    failed: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9 9l6 6M15 9l-6 6" />
      </>
    ),
    change: <path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3" />,
    system: <path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5" />,
  }
  return (
    <svg className={styles.kindIcon} data-kind={kind} viewBox="0 0 24 24" aria-hidden="true">
      {paths[kind]}
    </svg>
  )
}

export type ActivityColumnId = 'date' | 'time' | 'who' | 'event' | 'item' | 'far' | 'watched' | 'method' | 'device' | 'client' | 'ip' | 'details'

export interface ActivityTableKind {
  /** Columns this table does not have (the person view has no Who). */
  without: readonly ActivityColumnId[]
  /** Columns hidden until chosen in the Columns menu. */
  hide: readonly ActivityColumnId[]
}

/** The activity columns for a context and a table kind (a module constant, so the columns stay the same object). */
export function useActivityColumns(ctx: RowContext, kind: ActivityTableKind): TableColumn<ActivityEvent>[] {
  const { t } = useTranslation()
  return useMemo(() => {
    const event = (e: ActivityEvent) =>
      e.kind === 'play'
        ? t(ctx.playing.has(playKey(e)) ? 'web_admin_devices_watching' : 'web_admin_devices_watched')
        : e.kind === 'signin'
          ? t('web_admin_devices_signed_in')
          : e.kind === 'failed'
            ? t('web_admin_devices_failed_signin')
            : (e.text ?? '')
    const method = (e: ActivityEvent) => (e.method === 'direct' ? t('web_admin_overview_method_direct_play') : e.method === 'transcode' ? t('web_admin_devices_transcoding') : null)
    const who = (e: ActivityEvent) => (e.userId ? (ctx.names.get(e.userId) ?? null) : null)
    const title = (e: ActivityEvent) => (e.kind === 'play' ? playTitle(e, e.itemId ? ctx.details?.get(e.itemId) : undefined) : null)
    const time = new Intl.DateTimeFormat(ctx.lang, { hour: 'numeric', minute: '2-digit' })

    const all: TableColumn<ActivityEvent>[] = [
      {
        id: 'date',
        header: t('web_admin_devices_col_date'),
        width: 120,
        firstDesc: true,
        sortValue: (e) => e.at,
        cell: (e) => <span className={styles.muted}>{dateLabel(e.at, ctx.now, ctx.lang, t)}</span>,
      },
      {
        id: 'time',
        header: t('web_admin_devices_col_time'),
        width: 96,
        firstDesc: true,
        sortValue: (e) => e.at,
        cell: (e) => <span className={styles.muted}>{time.format(e.at)}</span>,
      },
      {
        id: 'who',
        header: t('web_admin_devices_col_who'),
        width: 170,
        sortValue: who,
        cell: (e) => {
          const name = who(e)
          if (e.userId && name)
            return (
              <Link to={personActivity(e.userId, ctx.days)} className={styles.who} data-focusable data-admin-who={e.userId}>
                <Avatar name={name} id={e.userId} size={24} />
                <span className={styles.whoName} dir="auto">
                  {name}
                </span>
              </Link>
            )
          return <span className={styles.muted}>{t(e.kind === 'system' || e.kind === 'change' ? 'web_admin_devices_who_server' : 'web_admin_devices_who_unknown')}</span>
        },
      },
      {
        id: 'event',
        header: t('web_admin_devices_col_event'),
        // wide enough for the usual events ("Scan media library", "Changed access for…")
        width: 230,
        sortValue: event,
        cell: (e) => (
          <span className={styles.what} data-tip={e.kind === 'failed' ? (e.text ?? undefined) : event(e)}>
            <KindIcon kind={e.kind} />
            <span className={e.kind === 'failed' ? `${styles.whatText} ${styles.bad}` : styles.whatText} dir="auto">
              {event(e)}
            </span>
          </span>
        ),
      },
      {
        id: 'item',
        header: t('web_admin_devices_col_item'),
        width: 320,
        sortValue: title,
        cell: (e) => {
          if (e.kind !== 'play') return null
          const d = e.itemId ? ctx.details?.get(e.itemId) : undefined
          const text = title(e) ?? t('web_admin_users_watched_gone')
          return d && e.itemId ? (
            <Link to={nav.item(e.itemId)} className={styles.title} dir="auto" data-tip={text} data-tip-when="overflow" data-focusable data-admin-log-item>
              {text}
            </Link>
          ) : (
            <span className={styles.titleGone} dir="auto" data-tip={text} data-tip-when="overflow">
              {text}
            </span>
          )
        },
      },
      {
        id: 'far',
        header: t('web_admin_devices_col_how_far'),
        width: 200,
        firstDesc: true,
        sortValue: (e) => (e.kind === 'play' ? farShare(farOf(e, ctx)) : null),
        cell: (e) => {
          if (e.kind !== 'play') return null
          const far = farOf(e, ctx)
          const share = farShare(far)
          const text =
            far?.state === 'playing'
              ? t('web_admin_devices_playing_now')
              : far?.state === 'finished'
                ? t('web_admin_devices_finished')
                : far?.state === 'part'
                  ? t('web_admin_devices_of_min', { p1: far.watchedMin, p2: far.totalMin })
                  : null
          return (
            <span className={styles.far}>
              {share != null && (
                <span className={styles.farBar} data-state={far?.state}>
                  <span style={{ inlineSize: `${Math.round(share * 100)}%` }} />
                </span>
              )}
              {text && <span className={styles.farText}>{text}</span>}
            </span>
          )
        },
      },
      {
        id: 'watched',
        header: t('web_admin_devices_col_time_watched'),
        width: 160,
        firstDesc: true,
        align: 'end',
        sortValue: (e) => e.seconds,
        cell: (e) => (e.seconds != null ? t('web_admin_devices_min', { p1: Math.round(e.seconds / 60) }) : null),
      },
      { id: 'method', header: t('web_admin_devices_col_method'), width: 130, sortValue: method, cell: (e) => <span className={styles.muted}>{method(e)}</span> },
      {
        id: 'device',
        header: t('web_admin_devices_col_device'),
        width: 170,
        sortValue: (e) => e.device,
        cell: (e) => {
          if (!e.device) return null
          const id = ctx.deviceIds.get(deviceKey(e.device, e.client))
          return id ? (
            <Link to={nav.admin.device(id)} className={styles.deviceLink} dir="auto" data-focusable>
              {e.device}
            </Link>
          ) : (
            <span className={styles.muted} dir="auto">
              {e.device}
            </span>
          )
        },
      },
      { id: 'client', header: t('web_admin_devices_col_client'), width: 160, sortValue: (e) => e.client, cell: (e) => <span className={styles.muted}>{e.client}</span> },
      { id: 'ip', header: t('web_admin_devices_col_ip'), width: 140, sortValue: (e) => ipOf(e.note), cell: (e) => <span className={styles.mono}>{ipOf(e.note)}</span> },
      {
        id: 'details',
        header: t('web_admin_devices_col_details'),
        width: 260,
        sortValue: (e) => (e.kind === 'failed' ? e.text : e.note),
        cell: (e) => {
          const text = e.kind === 'failed' ? [e.text, e.note].filter(Boolean).join(' · ') : e.kind === 'signin' ? null : e.note
          return (
            <span className={styles.muted} dir="auto" data-tip={text ?? undefined} data-tip-when="overflow">
              {text}
            </span>
          )
        },
      },
    ]
    return all.filter((c) => !kind.without.includes(c.id as ActivityColumnId)).map((c) => (kind.hide.includes(c.id as ActivityColumnId) ? { ...c, hidden: true } : c))
  }, [t, ctx, kind])
}

/** The log: every column; client, IP, details and method hidden at first. */
export const LOG_TABLE: ActivityTableKind = { without: [], hide: ['method', 'client', 'ip', 'details'] }
/** One person's plays: no Who; event, client, IP and details hidden at first. */
export const PERSON_TABLE: ActivityTableKind = { without: ['who'], hide: ['event', 'client', 'ip', 'details'] }
/** One device's plays: no device, client or IP. */
export const DEVICE_TABLE: ActivityTableKind = { without: ['device', 'client', 'ip'], hide: ['method', 'details', 'far'] }
