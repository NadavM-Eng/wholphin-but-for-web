import { describe, expect, it } from 'vitest'
import { formatBuild, formatBuildDate } from './buildInfo'

describe('build info', () => {
  it('formats the date in the interface language', () => {
    expect(formatBuildDate('2026-12-08', 'en')).toBe('Dec 8, 2026')
    expect(formatBuildDate('2026-12-08', 'en-GB')).toBe('8 Dec 2026')
    expect(formatBuildDate('2026-12-08', 'he')).toContain('2026')
  })
  it('returns nothing for a missing or malformed date', () => {
    expect(formatBuildDate('', 'en')).toBe('')
    expect(formatBuildDate('soon', 'en')).toBe('')
  })
  it('puts the date first and isolates the commit', () => {
    expect(formatBuild({ commit: '6ac7936', date: '2026-12-08' }, 'en-GB')).toBe('8 Dec 2026 · ⁦6ac7936⁩')
  })
  it('shows only the commit without a date', () => {
    expect(formatBuild({ commit: 'dev', date: '' }, 'en')).toBe('⁦dev⁩')
  })
  it('survives an unknown language tag', () => {
    expect(formatBuildDate('2026-12-08', 'not a tag')).toBe('2026-12-08')
  })
})
