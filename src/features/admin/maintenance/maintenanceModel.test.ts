import { describe, expect, it } from 'vitest'
import { fromDraft, isFromPlugin, nextRun, taskRow, TICKS_PER_HOUR, toDraft, tookText } from './maintenanceModel'

describe('maintenance model', () => {
  it('reads a task as a row', () => {
    const r = taskRow({
      Id: 't',
      Name: 'Scan media library',
      Category: 'Library',
      State: 'Idle',
      LastExecutionResult: { StartTimeUtc: '2026-12-05T10:00:00Z', EndTimeUtc: '2026-12-05T10:01:04Z', Status: 'Failed', ErrorMessage: 'HTTP 503' },
    })
    expect(r).toMatchObject({ category: 'Library', fromPlugin: false, took: 64_000, result: 'failed', error: 'HTTP 503' })
    expect(taskRow({ Id: 'p', Category: 'Intro Skipper', State: 'Running', CurrentProgressPercentage: 42 })).toMatchObject({ fromPlugin: true, result: 'running', percent: 42 })
    expect(taskRow({ Id: 'n', Category: 'Maintenance', State: 'Idle' }).result).toBe('never')
    expect(isFromPlugin('Live TV')).toBe(false)
  })
  it('says how long it took', () => {
    expect(tookText(12_000)).toBe('12 s')
    expect(tookText(64_000)).toBe('1 min 4 s')
    expect(tookText(26 * 60_000)).toBe('26 min')
    expect(tookText(125 * 60_000)).toBe('2 h 5 min')
    expect(tookText(300)).toBe('< 1 s')
  })
  it('builds and reads triggers', () => {
    const weekly = fromDraft({ kind: 'WeeklyTrigger', at: 3, day: 'Sunday', every: 24, stopAfter: 2 })
    expect(weekly).toEqual({ Type: 'WeeklyTrigger', TimeOfDayTicks: 3 * TICKS_PER_HOUR, DayOfWeek: 'Sunday', MaxRuntimeTicks: 2 * TICKS_PER_HOUR })
    expect(toDraft(weekly)).toMatchObject({ kind: 'WeeklyTrigger', at: 3, day: 'Sunday', stopAfter: 2 })
    expect(fromDraft({ kind: 'IntervalTrigger', at: 0, day: 'Sunday', every: 12, stopAfter: null })).toEqual({ Type: 'IntervalTrigger', IntervalTicks: 12 * TICKS_PER_HOUR })
    expect(fromDraft({ kind: 'StartupTrigger', at: 0, day: 'Sunday', every: 24, stopAfter: null })).toEqual({ Type: 'StartupTrigger' })
  })
  it('finds the next run', () => {
    const now = new Date(2026, 11, 5, 20, 0).getTime() // Saturday 8 PM
    expect(nextRun([{ Type: 'DailyTrigger', TimeOfDayTicks: 17 * TICKS_PER_HOUR }], now, null)).toBe(new Date(2026, 11, 6, 17, 0).getTime())
    expect(nextRun([{ Type: 'WeeklyTrigger', TimeOfDayTicks: 3 * TICKS_PER_HOUR, DayOfWeek: 'Monday' }], now, null)).toBe(new Date(2026, 11, 7, 3, 0).getTime())
    expect(nextRun([{ Type: 'IntervalTrigger', IntervalTicks: 12 * TICKS_PER_HOUR }], now, now - 11.8 * 3_600_000)).toBe(now + 0.2 * 3_600_000)
    expect(nextRun([{ Type: 'StartupTrigger' }], now, null)).toBeNull()
  })
})
