// The four solid tiles under the Overview's top bar (design D): streams now, plays in the period with the trend, what needs attention, running tasks; each a link to its panel (attention opens its list).
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { toNowPlayingRows } from '../api/nowPlaying'
import { useScheduledTasks, useSessions } from '../api/queries'
import { StatTile, StatTiles as KitTiles, TileIcon, type TileTone } from '../ui/StatTile'
import { runningTasks, toneCounts } from './overviewModel'
import { PLAYING_ID, PLAYS_ID, TASKS_ID } from './sectionIds'
import { shortNumber, type Stats } from './statsModel'
import { useAttentionLines } from './useAttentionLines'

/** A tile shows the busy wording (no "now") from this many streams on, as the Now playing panel turns compact. */
export const BUSY_STREAMS = 6

type Tile = { key: 'streams' | 'plays' | 'attention' | 'tasks'; value: string; caption: ReactNode; title?: string; target?: string }

export function StatTiles({ stats, days, onAttention }: { stats: Stats | null; days: number; onAttention: () => void }) {
  const { t, i18n } = useTranslation()
  const sessions = useSessions()
  const tasks = useScheduledTasks()
  const { lines, isPending: attentionPending } = useAttentionLines()
  const lang = i18n.language

  const tiles = useMemo((): Tile[] => {
    const dash = '–'
    const playing = toNowPlayingRows(sessions.data)
    const transcoding = playing.filter((r) => r.playMethod === 'Transcode').length
    const running = runningTasks(tasks.data)
    const first = running.find((r) => r.percent != null) ?? running[0]
    const counts = toneCounts(lines.map((l) => l.tone))
    const busy = playing.length >= BUSY_STREAMS
    const streamWord = t(busy ? 'web_admin_overview_tile_streams_busy' : 'web_admin_overview_tile_streams')
    const trend = stats?.trendPercent
    const trendText =
      trend == null ? null : trend >= 0 ? t('web_admin_overview_trend_up', { p1: trend }) : t('web_admin_overview_trend_down', { p1: Math.abs(trend) })
    const attentionDetail = counts.err
      ? t('web_admin_overview_count_errors', { count: counts.err })
      : counts.warn
        ? t('web_admin_overview_count_warnings', { count: counts.warn })
        : counts.note
          ? t('web_admin_overview_count_notes', { count: counts.note })
          : t('web_admin_overview_tile_attention_clear')
    return [
      {
        key: 'streams',
        target: PLAYING_ID,
        value: sessions.data ? shortNumber(playing.length, lang) : dash,
        caption: transcoding > 0 ? `${streamWord} · ${t('web_admin_overview_streams_transcoding', { count: transcoding })}` : streamWord,
      },
      {
        key: 'plays',
        target: PLAYS_ID,
        value: stats ? shortNumber(stats.totalPlays, lang) : dash,
        caption: (
          <>
            {t('web_admin_overview_tile_plays', { count: days })}
            {trendText && <span> {trendText}</span>}
          </>
        ),
        title: trendText ? t('web_admin_overview_trend_label', { p1: trendText, count: days }) : undefined,
      },
      {
        key: 'attention',
        value: attentionPending && lines.length === 0 ? dash : shortNumber(lines.length, lang),
        caption: `${t('web_admin_overview_need_attention')} · ${attentionDetail}`,
      },
      {
        key: 'tasks',
        target: TASKS_ID,
        value: tasks.data ? shortNumber(running.length, lang) : dash,
        caption: `${t('web_admin_overview_tasks_running')} · ${
          first
            ? first.percent != null
              ? t('web_admin_overview_task_at', { p1: first.name, p2: Math.round(first.percent) })
              : first.name
            : t('web_admin_overview_tile_tasks_idle')
        }`,
      },
    ]
  }, [sessions.data, tasks.data, lines, attentionPending, stats, days, lang, t])

  const tones: Record<Tile['key'], TileTone> = { streams: 'blue', plays: 'purple', attention: 'red', tasks: 'olive' }
  return (
    <KitTiles label={t('web_admin_overview_tiles')}>
      {tiles.map((tile) => (
        <StatTile
          key={tile.key}
          name={tile.key}
          tone={tones[tile.key]}
          icon={<OverviewTileIcon name={tile.key} />}
          value={tile.value}
          caption={tile.caption}
          title={tile.target ? tile.title : t('web_admin_overview_attention_open')}
          anchor={tile.target}
          onClick={tile.target ? undefined : onAttention}
        />
      ))}
    </KitTiles>
  )
}

/** The tiles' 44dp stroke icons, as drawn in design D. */
function OverviewTileIcon({ name }: { name: Tile['key'] }) {
  const paths: Record<Tile['key'], ReactNode> = {
    streams: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M10 8.5l5 3.5-5 3.5z" />
      </>
    ),
    plays: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
    attention: (
      <>
        <path d="M12 4l9 16H3z" />
        <path d="M12 10v4M12 17v.5" />
      </>
    ),
    tasks: (
      <>
        <path d="M14.5 5.5a4 4 0 0 0 4.9 4.9L11 18.8a2 2 0 0 1-2.8-2.8z" />
        <path d="M14.5 5.5l2-2 4 4-2 2" />
      </>
    ),
  }
  return <TileIcon>{paths[name]}</TileIcon>
}
