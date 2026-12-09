// Tests of the Overview's pure mappings: attention links and tones, running tasks, activity rows and the last hour, relative and short ages, clock text and transcode reasons.
import { ALL_PEOPLE } from '../ui/peopleChoice'
import { describe, expect, it } from 'vitest'
import en from '../../../i18n/extra/admin/en/overview.json'
import type { NowPlayingRow } from '../api/nowPlaying'
import type { AttentionItem } from '../api/useAttention'
import { SUBJECTS, type Subject } from '../shell/subjects'
import {
  activityLink,
  KNOWN_REASONS,
  activityRows,
  attentionHref,
  clockText,
  attentionTagKey,
  convertedTicks,
  failedSignIns,
  idleSessions,
  reasonRows,
  relativeTime,
  runningTasks,
  shortAge,
  lastHour,
  convertedParts,
  attentionTone,
  toneCounts,
} from './overviewModel'

const withShipped = (...ids: string[]): Subject[] => SUBJECTS.map((s) => ({ ...s, shipped: s.id === 'overview' || ids.includes(s.id) }))
const item = (area: 'server' | 'tasks' | 'plugins', id?: string): AttentionItem => ({
  id: 'x',
  kind: 'restart',
  severity: 'warn',
  textKey: 'k',
  values: {},
  target: { area, id },
})

describe('attentionHref', () => {
  it('is plain text while the subject is not shipped', () => {
    expect(attentionHref(item('server'), withShipped())).toBeNull()
    expect(attentionHref(item('tasks', 'a'), withShipped('server'))).toBeNull()
  })
  it('links to the subject route once shipped', () => {
    expect(attentionHref(item('server'), withShipped('server'))).toBe('/admin/server')
    expect(attentionHref(item('tasks', 'a b'), withShipped('maintenance'))).toBe('/admin/maintenance/tasks/a%20b')
    expect(attentionHref(item('plugins'), withShipped('plugins'))).toBe('/admin/plugins')
  })
})

describe('attentionTone', () => {
  it('makes a plugin waiting for the restart a note and keeps the rest', () => {
    expect(attentionTone({ kind: 'pluginRestart', severity: 'warn' })).toBe('note')
    expect(attentionTone({ kind: 'taskFailed', severity: 'err' })).toBe('err')
    expect(toneCounts(['err', 'warn', 'warn', 'note'])).toEqual({ err: 1, warn: 2, note: 1 })
  })
})

describe('runningTasks', () => {
  it('keeps running and cancelling visible tasks, sorted by name', () => {
    const rows = runningTasks([
      { Id: '2', Name: 'Scan', State: 'Running', CurrentProgressPercentage: 140 },
      { Id: '1', Name: 'Clean', State: 'Cancelling' },
      { Id: '3', Name: 'Idle', State: 'Idle' },
      { Id: '4', Name: 'Hidden', State: 'Running', IsHidden: true },
    ])
    expect(rows.map((r) => r.name)).toEqual(['Clean', 'Scan'])
    expect(rows[0]).toMatchObject({ cancelling: true, percent: null })
    expect(rows[1].percent).toBe(100)
  })
})

describe('activityRows', () => {
  it('maps severity to a tone and prefers the short overview', () => {
    const rows = activityRows([
      { Id: 5, Name: 'a', ShortOverview: 's', Overview: 'o', Severity: 'Warning' },
      { Id: 4, Name: 'b', Overview: 'o', Severity: 'Information' },
    ])
    expect(rows[0]).toMatchObject({ detail: 's', tone: 'warn' })
    expect(rows[1]).toMatchObject({ detail: 'o', tone: 'neutral' })
    expect(activityRows(undefined)).toEqual([])
  })
})

describe('relativeTime', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  it('speaks in the largest fitting unit', () => {
    expect(relativeTime('2026-11-28T11:58:00Z', now, 'en')).toBe('2 minutes ago')
    expect(relativeTime('2026-11-27T12:00:00Z', now, 'en')).toBe('yesterday')
    expect(relativeTime('2026-11-28T11:59:50Z', now, 'en')).toBe('10 seconds ago')
  })
  it('returns null for nothing or garbage', () => {
    expect(relativeTime(null, now)).toBeNull()
    expect(relativeTime('nope', now)).toBeNull()
  })
})

describe('shortAge', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  it('gives a short unit for the time column', () => {
    expect(shortAge('2026-11-28T11:57:00Z', now, 'en')).toBe('3 min')
    expect(shortAge('2026-11-28T09:00:00Z', now, 'en')).toBe('3 hr')
    expect(shortAge('2026-11-28T11:59:58Z', now, 'en')).toBe('2 sec')
    expect(shortAge(null, now)).toBeNull()
  })
})

describe('lastHour', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  it('counts the last hour and its failed sign-ins and errors', () => {
    const h = lastHour(
      [
        { Date: '2026-11-28T11:57:00Z', Type: 'AuthenticationFailed', Severity: 'Error' },
        { Date: '2026-11-28T11:30:00Z', Severity: 'Error' },
        { Date: '2026-11-28T10:00:00Z' },
      ],
      now,
    )
    expect(h).toEqual({ count: 2, capped: false, failedSignIns: 1, errors: 2 })
    expect(lastHour([{ Date: '2026-11-28T11:59:00Z' }], now).capped).toBe(true)
    expect(lastHour(undefined, now)).toEqual({ count: 0, capped: false, failedSignIns: 0, errors: 0 })
  })
})

describe('convertedParts', () => {
  it('takes the parts from the reasons, else from the copied/converted flags', () => {
    const reasons = ['ContainerNotSupported', 'VideoCodecNotSupported', 'VideoBitDepthNotSupported']
    expect(convertedParts({ reasons, isVideoDirect: null, isAudioDirect: null })).toEqual(['video', 'container'])
    expect(convertedParts({ reasons: [], isVideoDirect: false, isAudioDirect: true })).toEqual(['video'])
    expect(convertedParts({ reasons: [], isVideoDirect: null, isAudioDirect: null })).toEqual([])
  })
})

describe('clockText', () => {
  it('formats minutes and hours', () => {
    expect(clockText(980 * 10_000_000)).toBe('16:20')
    expect(clockText(3723 * 10_000_000)).toBe('1:02:03')
    expect(clockText(null)).toBe('00:00')
  })
})

describe('convertedTicks', () => {
  const row = { runtimeTicks: 1000, transcode: { completionPercent: 50 } } as unknown as NowPlayingRow
  it('is the completion share of the runtime', () => {
    expect(convertedTicks(row)).toBe(500)
    expect(convertedTicks({ ...row, runtimeTicks: null })).toBeNull()
  })
})

describe('reasonRows', () => {
  it('orders by part, drops duplicates and keeps unknown names raw', () => {
    const rows = reasonRows(['AudioCodecNotSupported', 'VideoCodecNotSupported', 'VideoCodecNotSupported', 'SomethingNew'])
    expect(rows.map((r) => [r.reason, r.part])).toEqual([
      ['VideoCodecNotSupported', 'video'],
      ['AudioCodecNotSupported', 'audio'],
      ['SomethingNew', 'other'],
    ])
    expect(rows[2].textKey).toBeNull()
  })
  it('has a text for every known reason', () => {
    const texts = en as Record<string, string>
    for (const r of KNOWN_REASONS) expect(texts[`web_admin_overview_reason_${r}`], r).toBeTruthy()
  })
})

describe('failedSignIns', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  it('counts only failed sign-ins of the last 7 days and names the newest', () => {
    const r = failedSignIns(
      [
        { Type: 'AuthenticationFailed', Date: '2026-11-28T10:00:00Z', Name: 'new' },
        { Type: 'AuthenticationFailed', Date: '2026-11-28T08:00:00Z', Name: 'older' },
        { Type: 'AuthenticationFailed', Date: '2026-11-25T08:00:00Z', Name: 'in the window' },
        { Type: 'AuthenticationFailed', Date: '2026-11-20T08:00:00Z', Name: 'too old' },
        { Type: 'AuthenticationSucceeded', Date: '2026-11-28T11:00:00Z', Name: 'ok' },
      ],
      now,
    )
    expect(r).toEqual({ count: 3, latest: 'new', latestDate: '2026-11-28T10:00:00Z' })
    expect(failedSignIns([], now)).toBeNull()
    expect(failedSignIns(undefined, now)).toBeNull()
  })
})

describe('idleSessions', () => {
  it('keeps user sessions that play nothing', () => {
    const rows = idleSessions([
      { Id: 'a', UserId: 'u1', UserName: 'Alex', Client: 'C', DeviceName: 'D', LastActivityDate: '2026-11-28T11:59:00Z' },
      { Id: 'b', UserId: 'u2', UserName: 'Sam', NowPlayingItem: { Id: 'x' } },
      { Id: 'c', UserId: '00000000000000000000000000000000', UserName: 'none' },
      { Id: 'd' },
    ])
    expect(rows.map((r) => r.sessionId)).toEqual(['a'])
    expect(rows[0]).toMatchObject({ userName: 'Alex', client: 'C', lastActivity: '2026-11-28T11:59:00Z' })
  })
})

describe('attentionTagKey', () => {
  it('names the area', () => {
    expect(attentionTagKey('diskFull')).toBe('web_admin_overview_tag_storage')
    expect(attentionTagKey('signIn')).toBe('web_admin_overview_tag_signin')
  })
})

describe('activityLink', () => {
  it('leads a watching chart to the log of its kind, period and people', () => {
    expect(activityLink('play', 7, ALL_PEOPLE)).toBe('/admin/activity?kind=play')
    expect(activityLink('play', 30, { kind: 'only', ids: ['a', 'b'] })).toBe('/admin/activity?days=30&user=a%2Cb&kind=play')
    expect(activityLink('signin', 1, { kind: 'except', ids: ['c'] })).toBe('/admin/activity?days=1&except=c&kind=signin')
  })

  it('takes the shortest log period that covers the chart, 90 days at most', () => {
    expect(activityLink('play', 14, ALL_PEOPLE)).toBe('/admin/activity?days=30&kind=play')
    expect(activityLink('play', 365, ALL_PEOPLE)).toBe('/admin/activity?days=90&kind=play')
  })

  it('is null while Activity is not shipped', () => {
    expect(activityLink('play', 7, ALL_PEOPLE, [{ id: 'devices', path: '/admin/devices', labelKey: 'k', shipped: false }])).toBeNull()
  })
})
