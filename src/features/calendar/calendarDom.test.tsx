// Mixed-direction text in the calendar's rows and month cells (Hebrew titles in the English UI, English titles in the Hebrew UI), the Hebrew strings and their plurals.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18next, initI18n, setLanguage } from '../../i18n'
import extraEn from '../../i18n/extra/en.json'
import extraHe from '../../i18n/extra/he.json'
import { useSessionStore, type CurrentSession } from '../../stores/session'
import { AgendaRow } from './AgendaRow'
import { viewRange } from './calendarDates'
import { buildEntries, groupByDay } from './calendarEntries'
import { CalendarOverlays } from './CalendarOverlays'
import { EntryLine } from './EntryLine'
import { calendarMonthFixture } from './fixtures'
import { MonthCell } from './MonthCell'
import type { CalendarEntry } from './types'

const base = new Date(2026, 11, 7)

beforeAll(async () => {
  vi.stubEnv('TZ', 'Asia/Jerusalem')
  await initI18n('en')
})
afterAll(async () => {
  vi.unstubAllEnvs()
  await setLanguage('en')
})
beforeEach(() => {
  useSessionStore.setState({ current: { server: { id: 'srv' }, user: { id: 'u1' }, api: {} } as unknown as CurrentSession })
})
afterEach(() => {
  cleanup()
  useSessionStore.setState({ current: null })
})

const range = () => viewRange('agenda', base, 1)
const entries = (): CalendarEntry[] =>
  buildEntries(calendarMonthFixture(base).events, range(), {
    filters: { chips: [], mode: 'any', not: false, showUnmonitored: false },
    collapse: true,
  })
const byTitle = (t: string) => entries().find((e) => e.event.title === t)!

function show(node: ReactNode, locale: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <CalendarOverlays locale={locale} now={new Date(2026, 11, 7, 20).getTime()} today={base} phone={false} requested={new Set(['movie:81234'])} openDayView={() => {}}>
          {node}
        </CalendarOverlays>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('titles in either language', () => {
  it('gives a Hebrew title and episode name their own direction in the English UI; the code and time stay left to right', async () => {
    await setLanguage('en')
    const { container } = show(<AgendaRow entry={byTitle('עונת המלח')} />, 'en')
    const title = container.querySelector('[dir="auto"]')!
    expect(title.textContent).toBe('עונת המלח')
    const ltr = [...container.querySelectorAll('[dir="ltr"]')].map((e) => e.textContent)
    expect(ltr).toContain('S02E03')
    expect(ltr.some((s) => /9:00\sPM/.test(s ?? ''))).toBe(true)
    expect([...container.querySelectorAll('[dir="auto"]')].map((b) => b.textContent)).toContain('הגאות')
    // in the library: Play at the end
    expect(container.querySelector('[data-calendar-play]')).not.toBeNull()
  })

  it('gives an English title its own direction in the Hebrew UI, with the run code and the Hebrew group size', async () => {
    await setLanguage('he')
    const { container } = show(<AgendaRow entry={byTitle('Harbor Lights')} />, 'he')
    expect(container.querySelector('[dir="auto"]')!.textContent).toBe('Harbor Lights')
    const ltr = [...container.querySelectorAll('[dir="ltr"]')].map((e) => e.textContent)
    expect(ltr).toEqual(['09:00', 'S01E01–E04'])
    expect(container.textContent).toContain('4 פרקים')
    // a collapsed group has no Play
    expect(container.querySelector('[data-calendar-play]')).toBeNull()
  })

  it('never sets a fixed direction on a title, in either language', async () => {
    for (const lng of ['en', 'he']) {
      await setLanguage(lng)
      const { container } = show(
        <>
          {entries().map((e) => (
            <EntryLine key={e.key} entry={e} />
          ))}
        </>,
        lng,
      )
      const titles = entries().map((e) => e.event.title)
      for (const el of container.querySelectorAll('[data-calendar-entry] > [dir]')) {
        if (titles.includes(el.textContent ?? '')) expect(el.getAttribute('dir')).toBe('auto')
      }
      cleanup()
    }
  })

  it('shows "N more" in Hebrew under a busy day with Hebrew and English titles side by side', async () => {
    await setLanguage('he')
    const all = entries()
    const day = groupByDay(all, viewRange('day', base, 1), true)[0]
    const busy = {
      ...day,
      entries: [...day.entries, ...all.filter((e) => e.event.title === 'עונת המלח' || e.event.title === 'המגדלור הצפוני')],
    }
    const { container } = show(<MonthCell day={busy} outside={false} limit={4} open={new Set()} onToggle={() => {}} />, 'he')
    expect(container.querySelector('[data-calendar-more]')!.textContent).toBe(`עוד ${busy.entries.length - 4}`)
    expect(container.textContent).toContain('היום')
  })

  it('marks the end of a line: late, requested, group count, play', async () => {
    await setLanguage('en')
    const { container } = show(
      <>
        {entries().map((e) => (
          <EntryLine key={e.key} entry={e} />
        ))}
      </>,
      'en',
    )
    const marks = new Set([...container.querySelectorAll('[data-end-mark]')].map((m) => m.getAttribute('data-end-mark')))
    expect([...marks].sort()).toEqual(['group', 'play', 'requested'])
  })
})

describe('Hebrew calendar strings', () => {
  it('load with the Hebrew locale (extra/he.json) and are not wrapped as an English fallback', async () => {
    await setLanguage('he')
    expect(i18next.t('web_calendar_title')).toBe('לוח שנה')
    expect(i18next.t('web_calendar_all_day')).toBe('כל היום')
  })
  it('use Hebrew plural forms (one, two, other)', async () => {
    await setLanguage('he')
    expect(i18next.t('web_calendar_more', { count: 1 })).toBe('עוד אחד')
    expect(i18next.t('web_calendar_more', { count: 2 })).toBe('עוד שניים')
    expect(i18next.t('web_calendar_more', { count: 7 })).toBe('עוד 7')
    expect(i18next.t('web_calendar_show_n', { count: 2 })).toBe('הצגת שני פריטים')
    expect(i18next.t('web_calendar_show_n', { count: 21 })).toBe('הצגת 21 פריטים')
    expect(i18next.t('web_calendar_episodes', { count: 1 })).toBe('פרק אחד')
  })
  it('use English one / other', async () => {
    await setLanguage('en')
    expect(i18next.t('web_calendar_more', { count: 1 })).toBe('1 more')
    expect(i18next.t('web_calendar_show_n', { count: 21 })).toBe('Show 21 releases')
  })
  it('cover every English calendar string', () => {
    const stem = (k: string) => k.replace(/_(one|two|many|other)$/, '')
    const en = new Set(Object.keys(extraEn).filter((k) => k.startsWith('web_calendar_')).map(stem))
    const he = new Set(Object.keys(extraHe).map(stem))
    expect([...en].filter((k) => !he.has(k))).toEqual([])
  })
  it('never name a source', () => {
    const all = [...Object.entries(extraEn).filter(([k]) => k.startsWith('web_calendar_')), ...Object.entries(extraHe)]
    expect(all.filter(([, v]) => /sonarr|radarr|shoko/i.test(String(v)))).toEqual([])
  })
})
