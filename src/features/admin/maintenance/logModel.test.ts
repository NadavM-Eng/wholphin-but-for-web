import { describe, expect, it } from 'vitest'
import { filterLog, levelCounts, parseLog, transcodeLogInfo } from './logModel'

const TEXT = [
  '[2026-12-05 10:14:09.123 +00:00] [INF] [12] Main: Started',
  '[2026-12-05 10:40:19.001 +00:00] [WRN] [7] Subtitles: rate limit reached',
  '[2026-12-05 10:41:02.500 +00:00] [ERR] [7] Subtitles: Error downloading subtitles',
  '   at SubtitleManager.Download(...)',
  '',
].join('\n')

describe('log model', () => {
  it('reads entries with their continuation lines', () => {
    const e = parseLog(TEXT)
    expect(e).toHaveLength(3)
    expect(e[2]).toMatchObject({ time: '10:41:02', level: 'ERR', text: 'Subtitles: Error downloading subtitles\n   at SubtitleManager.Download(...)' })
    expect(levelCounts(e)).toEqual({ info: 1, warn: 1, error: 1 })
  })
  it('filters by level and search', () => {
    const e = parseLog(TEXT)
    expect(filterLog(e, new Set(['warn', 'error']), 'SUBTITLE').map((x) => x.index)).toEqual([1, 2])
    expect(filterLog(e, new Set(['info']), '')).toHaveLength(1)
  })
  it('reads a transcode log name', () => {
    expect(transcodeLogInfo('FFmpeg.Transcode-2026-12-05_19-58-11_a41c.log')).toEqual({ kind: 'Transcode', at: new Date(2026, 11, 5, 19, 58, 11).getTime() })
    expect(transcodeLogInfo('log_20261205.log')).toBeNull()
  })
})
