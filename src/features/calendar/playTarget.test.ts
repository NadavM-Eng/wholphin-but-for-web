// Which item Play opens: the matched episode or film, then provider lookups in order; never for a collapsed group or a missing file.
import { describe, expect, it, vi } from 'vitest'
import { toEntry } from './calendarEntries'
import { canPlay, providerLookups, resolvePlayTarget, type ProviderLookup } from './playTarget'
import type { CalendarEntry, CalendarEvent } from './types'

const ep = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: '1',
  source: 'Sonarr',
  type: 'Series',
  title: 'Invented Show',
  releaseDate: '2026-11-23T14:00:00Z',
  releaseType: 'Episode',
  hasFile: true,
  seasonNumber: 1,
  episodeNumber: 2,
  ...over,
})
const movie = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: '9-DigitalRelease',
  source: 'Radarr',
  type: 'Movie',
  title: 'Invented Film',
  releaseDate: '2026-11-23T00:00:00Z',
  releaseType: 'DigitalRelease',
  hasFile: true,
  ...over,
})
const entry = (e: CalendarEvent, over: Partial<CalendarEntry> = {}): CalendarEntry => ({ ...toEntry(e)!, ...over })

describe('play target', () => {
  it('is offered only with the file and not for a collapsed group', () => {
    expect(canPlay(entry(ep()))).toBe(true)
    expect(canPlay(entry(ep({ hasFile: false })))).toBe(false)
    expect(canPlay(entry(ep(), { collapsed: true }))).toBe(false)
  })

  it('opens the matched episode first, then the film', async () => {
    const lookup = vi.fn()
    expect(await resolvePlayTarget(entry(ep({ itemEpisodeId: 'e1', itemId: 's1' })), lookup)).toBe('e1')
    expect(await resolvePlayTarget(entry(movie({ itemId: 'm1' })), lookup)).toBe('m1')
    expect(lookup).not.toHaveBeenCalled()
  })

  it('looks the episode up by its own ids, then falls back to the series id, then the series ids', async () => {
    const asked: ProviderLookup[] = []
    const miss = async (q: ProviderLookup) => (asked.push(q), null)
    const e = ep({ episodeTvdbId: 55, episodeImdbId: 'tt5', tvdbId: 7, tmdbId: 8, itemId: 's1' })
    expect(await resolvePlayTarget(entry(e), miss)).toBe('s1')
    expect(asked).toEqual([{ providers: { Imdb: 'tt5', Tvdb: '55' }, types: 'Episode' }])

    asked.length = 0
    const hit = async (q: ProviderLookup) => (asked.push(q), q.types === 'Series' ? 'found' : null)
    expect(await resolvePlayTarget(entry(ep({ episodeTvdbId: 55, tvdbId: 7 })), hit)).toBe('found')
    expect(asked.map((q) => q.types)).toEqual(['Episode', 'Series'])
  })

  it('finds an episode through the lookup', async () => {
    expect(await resolvePlayTarget(entry(ep({ episodeTvdbId: 55, itemId: 's1' })), async () => 'ep-id')).toBe('ep-id')
  })

  it('treats a failing lookup as a miss', async () => {
    const boom = async () => {
      throw new Error('400')
    }
    expect(await resolvePlayTarget(entry(movie({ tmdbId: 3 })), boom)).toBeNull()
  })

  it('builds no lookup without ids', () => {
    expect(providerLookups(movie())).toEqual([])
    expect(providerLookups(movie({ tmdbId: 3, imdbId: 'tt3' }))).toEqual([{ providers: { Imdb: 'tt3', Tmdb: '3' }, types: 'Movie' }])
  })
})
