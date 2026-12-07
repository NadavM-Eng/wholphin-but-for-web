// Which Jellyfin item an entry's Play opens: the matched episode or film first, then a provider-id lookup through the plugin.
import type { CalendarEntry, CalendarEvent } from './types'

/** Provider ids for `GET /JellyfinEnhanced/items/by-providers` (keys as the plugin names them). */
export interface ProviderLookup {
  providers: Partial<Record<'Imdb' | 'Tvdb' | 'Tmdb', string>>
  types: 'Episode' | 'Series' | 'Movie'
}

/** Looks up one set of provider ids; resolves to a Jellyfin id or null when nothing visible matches. */
export type LookupFn = (q: ProviderLookup) => Promise<string | null>

/** Play is offered only for a single entry whose file is there (a collapsed group has none, as in the plugin). */
export function canPlay(entry: Pick<CalendarEntry, 'available' | 'collapsed'>): boolean {
  return entry.available && !entry.collapsed
}

/** The id the server already matched: the episode for an episode, the film for a film. */
export function directTarget(e: CalendarEvent): string | null {
  if (e.type === 'Series') return e.itemEpisodeId || null
  return e.itemId || null
}

const str = (v: string | number | null | undefined): string | undefined =>
  v == null || v === '' || v === 0 ? undefined : String(v)

function compact(p: ProviderLookup['providers']): ProviderLookup['providers'] | null {
  const out = Object.fromEntries(Object.entries(p).filter(([, v]) => v != null)) as ProviderLookup['providers']
  return Object.keys(out).length ? out : null
}

/**
 * The provider lookups to try, in order, when there is no direct id: an episode by its own ids, then the series; a
 * film by its ids.
 */
export function providerLookups(e: CalendarEvent): ProviderLookup[] {
  const out: ProviderLookup[] = []
  if (e.type === 'Series') {
    const ep = compact({ Imdb: str(e.episodeImdbId), Tvdb: str(e.episodeTvdbId) })
    if (ep) out.push({ providers: ep, types: 'Episode' })
    const series = compact({ Imdb: str(e.imdbId), Tvdb: str(e.tvdbId), Tmdb: str(e.tmdbId) })
    if (series) out.push({ providers: series, types: 'Series' })
  } else {
    const film = compact({ Imdb: str(e.imdbId), Tmdb: str(e.tmdbId) })
    if (film) out.push({ providers: film, types: 'Movie' })
  }
  return out
}

/**
 * The Jellyfin id Play opens (with `nav.item`). Episode: `itemEpisodeId`, else a lookup by the episode's own ids, else
 * the series' `itemId`, else a lookup by the series' ids. Film: `itemId`, else a lookup by its ids. Null when nothing
 * matches or Play is not offered.
 */
export async function resolvePlayTarget(entry: CalendarEntry, lookup: LookupFn): Promise<string | null> {
  if (!canPlay(entry)) return null
  const e = entry.event
  const direct = directTarget(e)
  if (direct) return direct
  const ask = async (q: ProviderLookup): Promise<string | null> => {
    try {
      return (await lookup(q)) || null
    } catch {
      // a failed lookup is a miss
      return null
    }
  }
  const [first, second] = providerLookups(e)
  if (e.type !== 'Series') return first ? ask(first) : null
  const episodeLookup = first?.types === 'Episode' ? first : null
  const seriesLookup = first?.types === 'Series' ? first : (second ?? null)
  const episode = episodeLookup ? await ask(episodeLookup) : null
  if (episode) return episode
  if (e.itemId) return e.itemId
  return seriesLookup ? ask(seriesLookup) : null
}
