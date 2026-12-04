// Unit tests of the Libraries helpers: the scan task's schedule in words and the run time.
import { describe, expect, it } from 'vitest'
import { defaultLibraryOptions, orderedProviders, runMinutes, scanTask, scheduleLines, typeKey } from './librariesModel'

const H = 36_000_000_000 // one hour in ticks

describe('libraries model', () => {
  it('finds the scan task by its key', () => {
    expect(scanTask([{ Key: 'Other' }, { Key: 'RefreshLibrary', Name: 'Scan' }])?.Name).toBe('Scan')
    expect(scanTask(undefined)).toBeNull()
  })

  it('says the schedule in words', () => {
    expect(scheduleLines([{ Type: 'IntervalTrigger', IntervalTicks: 12 * H }, { Type: 'DailyTrigger', TimeOfDayTicks: 3 * H + H / 2 }, { Type: 'StartupTrigger' }])).toEqual([
      { key: 'web_admin_libraries_every_hours', count: 12 },
      { key: 'web_admin_libraries_daily_at', p1: '03:30' },
      { key: 'web_admin_libraries_on_startup' },
    ])
    expect(scheduleLines(null)).toEqual([])
  })

  it('run minutes: at least one, none without both times', () => {
    expect(runMinutes('2026-12-04T10:00:00Z', '2026-12-04T10:14:20Z')).toBe(14)
    expect(runMinutes('2026-12-04T10:00:00Z', '2026-12-04T10:00:05Z')).toBe(1)
    expect(runMinutes(null, '2026-12-04T10:00:05Z')).toBeNull()
  })

  it('type names fall back to Other', () => {
    expect(typeKey('tvshows')).toBe('web_admin_libraries_type_tvshows')
    expect(typeKey('weird')).toBe('web_admin_libraries_type_unknown')
  })
})

describe('new library options', () => {
  it('turns on what the server enables by default, keeps its order, takes the default image limits', () => {
    const o = defaultLibraryOptions({
      MetadataSavers: [{ Name: 'Nfo', DefaultEnabled: false }],
      SubtitleFetchers: [{ Name: 'Open Subtitles', DefaultEnabled: true }],
      TypeOptions: [
        {
          Type: 'Movie',
          MetadataFetchers: [{ Name: 'TMDb', DefaultEnabled: true }, { Name: 'OMDb', DefaultEnabled: false }],
          ImageFetchers: [{ Name: 'TMDb', DefaultEnabled: true }],
          DefaultImageOptions: [{ Type: 'Backdrop', Limit: 1, MinWidth: 1280 }],
        },
      ],
    })
    expect(o.MetadataSavers).toEqual([])
    expect(o.DisabledSubtitleFetchers).toEqual([])
    expect(o.TypeOptions?.[0]).toMatchObject({ Type: 'Movie', MetadataFetchers: ['TMDb'], MetadataFetcherOrder: ['TMDb', 'OMDb'], ImageOptions: [{ Type: 'Backdrop', Limit: 1, MinWidth: 1280 }] })
    expect(o.EnableRealtimeMonitor).toBe(true)
  })

  it('orders providers by the saved order, drops unknown names, appends new ones', () => {
    expect(orderedProviders(['A', 'B', 'C'], ['C', 'X', 'A'], (n) => n !== 'B')).toEqual([
      { name: 'C', on: true },
      { name: 'A', on: true },
      { name: 'B', on: false },
    ])
  })
})
