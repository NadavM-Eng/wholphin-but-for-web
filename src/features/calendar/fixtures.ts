// Invented calendar answers in the plugin's shape, for the unit tests and the screenshot scene: English and Hebrew titles, a run of episodes, films, an unmonitored item, a finale.
// Self-contained (no runtime imports, extensions written out) because the screenshot scene loads it under Node.
import type { CalendarEvent, CalendarResponse } from './types.ts'

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const ID = (n: number) => n.toString(16).padStart(32, '0')

/** An episode airing at `hour:minute` UTC on the day `offset` days after `base` (as a UTC date). */
function episode(
  id: number,
  base: Date,
  offset: number,
  utc: string,
  over: Partial<CalendarEvent> & Pick<CalendarEvent, 'title' | 'seasonNumber' | 'episodeNumber'>,
): CalendarEvent {
  const d = addDays(base, offset)
  return {
    id: String(id),
    source: 'Sonarr',
    type: 'Series',
    releaseDate: `${dayKey(d)}T${utc}:00.0000000Z`,
    releaseType: 'Episode',
    hasFile: false,
    monitored: true,
    subtitle: `S${String(over.seasonNumber).padStart(2, '0')}E${String(over.episodeNumber).padStart(2, '0')} - ${over.episodeTitle ?? ''}`,
    instanceName: 'main',
    ...over,
  }
}

/** A film release on the day `offset` days after `base`, stamped 00:00 UTC as the plugin does. */
function film(id: number, base: Date, offset: number, releaseType: string, over: Partial<CalendarEvent> & Pick<CalendarEvent, 'title'>): CalendarEvent {
  return {
    id: `${id}-${releaseType}`,
    source: 'Radarr',
    type: 'Movie',
    subtitle: '2026',
    releaseDate: `${dayKey(addDays(base, offset))}T00:00:00.0000000Z`,
    releaseType,
    hasFile: false,
    monitored: true,
    instanceName: 'main',
    ...over,
  }
}

/**
 * A full answer around `base` (local midnight of a day). Titles are invented. Day 0 holds four episodes of one season
 * (they collapse), an English and a Hebrew series side by side, and a film; later days hold a finale, a film with its
 * file, an unmonitored episode and a Hebrew film.
 */
export function calendarFixture(base: Date): CalendarResponse {
  return {
    events: [
      ...[1, 2, 3, 4].map((n) =>
        episode(100 + n, base, 0, '14:00', {
          title: 'The Lantern Keepers',
          seasonNumber: 1,
          episodeNumber: n,
          episodeTitle: `Chapter ${n}`,
          seriesId: 11,
          tvdbId: 9011,
          tmdbId: 7011,
          hasFile: n <= 2,
          itemId: ID(11),
        }),
      ),
      episode(201, base, 0, '18:30', {
        title: 'הגשר הארוך',
        seasonNumber: 2,
        episodeNumber: 5,
        episodeTitle: 'הלילה שלפני',
        seriesId: 12,
        tvdbId: 9012,
        tmdbId: 7012,
        hasFile: true,
        itemId: ID(12),
        itemEpisodeId: ID(1205),
      }),
      episode(202, base, 0, '20:00', {
        title: 'Orbit of Small Things',
        seasonNumber: 3,
        episodeNumber: 1,
        episodeTitle: 'A very long episode name that keeps going so the line has to be cut somewhere',
        seriesId: 13,
        tvdbId: 9013,
        tmdbId: 7013,
      }),
      film(301, base, 0, 'DigitalRelease', { title: 'Paper Lighthouse', tmdbId: 8301, hasFile: true, itemId: ID(301) }),
      episode(401, base, 1, '20:00', {
        title: 'שעון החול',
        seasonNumber: 1,
        episodeNumber: 8,
        episodeTitle: 'Sand and Glass',
        seriesId: 14,
        tvdbId: 9014,
        tmdbId: 7014,
        finaleType: 'season',
      }),
      episode(402, base, 1, '05:00', {
        title: 'Quiet Harbour',
        seasonNumber: 4,
        episodeNumber: 2,
        episodeTitle: 'Low Tide',
        seriesId: 15,
        tvdbId: 9015,
        tmdbId: 7015,
        monitored: false,
      }),
      film(302, base, 2, 'CinemaRelease', { title: 'The Ninth Orchard', tmdbId: 8302 }),
      film(303, base, 3, 'PhysicalRelease', { title: 'מסע אל הכוכב השקט', tmdbId: 8303, hasFile: true, itemId: ID(303) }),
    ],
    errors: [],
  }
}

// ---- the boards' month (screenshots) ------------------------------------------------------------

type Ep = [offset: number, hour: number, minute: number, title: string, season: number, episode: number, name: string | null, extra?: Partial<CalendarEvent>]
type Film = [offset: number, releaseType: 'CinemaRelease' | 'DigitalRelease' | 'PhysicalRelease', title: string, extra?: Partial<CalendarEvent>]

let nextId = 5000
const series = new Map<string, number>()
const seriesId = (title: string) => {
  if (!series.has(title)) series.set(title, 700 + series.size)
  return series.get(title)!
}

/** An episode at a local wall-clock time, `offset` days after `base`. */
function localEpisode(base: Date, [offset, hour, minute, title, season, episode, name, extra]: Ep): CalendarEvent {
  const d = addDays(base, offset)
  const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute)
  const sid = seriesId(title)
  return {
    id: String(nextId++),
    source: 'Sonarr',
    type: 'Series',
    title,
    subtitle: `S${String(season).padStart(2, '0')}E${String(episode).padStart(2, '0')} - ${name ?? ''}`,
    releaseDate: at.toISOString(),
    releaseType: 'Episode',
    hasFile: false,
    monitored: true,
    seasonNumber: season,
    episodeNumber: episode,
    ...(name ? { episodeTitle: name } : {}),
    seriesId: sid,
    tvdbId: 90000 + sid,
    tmdbId: 70000 + sid,
    instanceName: 'main',
    ...extra,
  }
}

function localFilm(base: Date, [offset, releaseType, title, extra]: Film): CalendarEvent {
  return {
    id: `${nextId++}-${releaseType}`,
    source: 'Radarr',
    type: 'Movie',
    title,
    subtitle: String(base.getFullYear()),
    releaseDate: `${dayKey(addDays(base, offset))}T00:00:00.0000000Z`,
    releaseType,
    hasFile: false,
    monitored: true,
    tmdbId: 80000 + nextId,
    instanceName: 'main',
    ...extra,
  }
}

const OVERVIEW =
  'The crew of the Kestrel waits out a storm in a harbour town that does not want them there, while Mara finally opens the letter she has carried since the first episode.'
const HE_OVERVIEW = 'דייגים בעיירת חוף קטנה מתכוננים לסערה הראשונה של החורף.'

/**
 * A month of invented releases around `base` (today), shaped like the C3 boards: a full today (six releases, so
 * "2 more"), a collapsed run of four, a late episode, a requested film, an unmonitored episode, long titles, and
 * Hebrew titles beside English ones. Times are local wall-clock times.
 */
export function calendarMonthFixture(base: Date): CalendarResponse {
  nextId = 5000
  series.clear()
  const yes = { hasFile: true }
  const eps: Ep[] = [
    [0, 16, 0, 'Saltwater Kings', 1, 10, 'Low Tide', { ...yes, overview: OVERVIEW }],
    [0, 21, 0, 'The Glass Harbor', 3, 5, 'The Lantern Room'],
    [0, 21, 0, 'Copper Valley', 1, 8, 'Crossing'],
    [0, 22, 0, 'Small Town Signals', 1, 1, 'Static'],
    [0, 23, 30, 'Paper Moons', 1, 3, 'Margins'],
    [1, 19, 0, 'Night Shift at Orbit', 1, 6, 'Shore Leave'],
    [2, 21, 0, 'The Long Meridian', 1, 1, 'Departure'],
    [2, 21, 0, 'Ashfall', 4, 10, 'Embers'],
    [3, 20, 0, 'Quiet Engines', 2, 5, null, { monitored: false }],
    [4, 9, 0, 'Harbor Lights', 1, 1, 'The Bell'],
    [4, 9, 0, 'Harbor Lights', 1, 2, 'Two Lamps'],
    [4, 9, 0, 'Harbor Lights', 1, 3, 'Fog Line'],
    [4, 9, 0, 'Harbor Lights', 1, 4, 'Return'],
    [5, 18, 0, 'Ninth Lantern', 2, 7, null],
    [-2, 21, 0, 'Ashfall', 4, 9, 'Cinders'],
    [-4, 20, 0, 'Velvet Equation', 2, 1, 'Proof', yes],
    [-4, 21, 0, 'Quiet Engines', 2, 4, 'Idle', yes],
    [-3, 20, 0, 'The Glass Harbor', 3, 4, 'Undertow', yes],
    [-3, 22, 0, 'Paper Moons', 1, 2, 'Folds', yes],
    [-2, 20, 0, 'Night Shift at Orbit', 1, 5, 'Drift', yes],
    [-1, 21, 0, 'Ninth Lantern', 2, 6, 'Wick', yes],
    [7, 21, 0, 'עונת המלח', 2, 3, 'הגאות', { ...yes, overview: HE_OVERVIEW }],
    [8, 22, 0, 'המגדלור הצפוני', 1, 5, 'אור אחרון'],
    [8, 21, 0, 'Copper Valley', 1, 9, null],
    [9, 20, 0, 'הסיפור הארוך מאוד של משפחת אלמוג והדרך הגדולה אל ההרים', 1, 1, 'יציאה'],
    [9, 21, 0, 'The Long Meridian', 1, 2, 'Second Watch'],
    [10, 21, 0, 'Velvet Equation', 2, 2, null],
    [11, 21, 0, 'The Glass Harbor', 3, 6, null],
    [11, 23, 30, 'Paper Moons', 1, 4, null],
    [14, 21, 0, 'Copper Valley', 1, 10, null],
    [15, 21, 0, 'The Glass Harbor', 3, 7, null],
    [16, 21, 0, 'The Long Meridian', 1, 3, null],
    [18, 21, 0, 'Small Town Signals', 1, 2, null],
    [21, 21, 0, 'Night Shift at Orbit', 1, 7, null],
    [22, 21, 0, 'The Glass Harbor', 3, 8, null],
    [23, 21, 0, 'The Long Meridian', 1, 4, null],
  ]
  const films: Film[] = [
    [0, 'DigitalRelease', 'Ember & Oak'],
    [3, 'CinemaRelease', 'Cold Summit', { tmdbId: 81234 }],
    [-2, 'PhysicalRelease', 'The Last Cartographer of the Northern Sea Routes', yes],
    [-5, 'DigitalRelease', 'Arrowhead Drift'],
    [7, 'DigitalRelease', 'Arrowhead Drift'],
    [16, 'CinemaRelease', 'Northbound'],
    [18, 'CinemaRelease', 'The Winter Ledger', {
      overview: 'A small-town bookkeeper finds a ledger that balances the accounts of people who have not been born yet, and the town decides it would rather not know.',
    }],
    [10, 'PhysicalRelease', 'Harbor Lights Live'],
  ]
  return {
    events: [...eps.map((e) => localEpisode(base, e)), ...films.map((f) => localFilm(base, f))],
    errors: [],
  }
}

/** The TMDb ids the screenshot scene marks as the person's requests (Cold Summit). */
export const FIXTURE_REQUESTED = ['movie:81234']
