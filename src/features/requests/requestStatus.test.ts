// Tests the Request content status rules: Seerr media and request statuses to one row status and one button, and the seasons dialog's locking and selection.
import { describe, expect, it } from 'vitest'
import type { MediaRequest, TvDetails } from '../../api/seerr'
import {
  allSeasonsState,
  filmRowState,
  initialSeasons,
  requestableSeasons,
  requestRowState,
  requestSeasonNumbers,
  seasonCount,
  seasonRows,
  seasonTicked,
  showRowState,
  toggleAllSeasons,
  toggleSeasonRow,
  type TitleFacts,
} from './requestStatus'

const ME = 7
const OTHER = 9

const req = (id: number, status: number, by: number, extra: Partial<MediaRequest> = {}): MediaRequest => ({
  id,
  status,
  requestedBy: { id: by },
  createdAt: `2026-12-0${(id % 9) + 1}T10:00:00.000Z`,
  ...extra,
})

const facts = (f: Partial<TitleFacts>): TitleFacts => ({ availability: 'UNKNOWN', requests: [], userId: ME, playable: false, ...f })

describe('filmRowState', () => {
  it('offers Request for a title nobody asked for', () => {
    expect(filmRowState(facts({}))).toMatchObject({ status: 'none', action: 'request' })
    // a title removed from the library can be asked for again
    expect(filmRowState(facts({ availability: 'DELETED' }))).toMatchObject({ status: 'gone', action: 'request' })
  })

  it("a film gone from the library: someone else's open request shows instead of Request; an old completed one does not", () => {
    const gone = facts({ availability: 'DELETED', requests: [req(1, 5, OTHER)] })
    expect(filmRowState(gone)).toMatchObject({ status: 'gone', action: 'request' })
    expect(filmRowState({ ...gone, requests: [req(1, 5, OTHER), req(2, 1, OTHER)] })).toMatchObject({ status: 'waiting', action: null, by: 'other' })
    expect(filmRowState({ ...gone, requests: [req(2, 2, OTHER)] })).toMatchObject({ status: 'approved', by: 'other' })
    // the person's own new request waiting: Cancel request
    expect(filmRowState({ ...gone, requests: [req(1, 5, ME), req(3, 1, ME)] })).toMatchObject({ status: 'waiting', action: 'cancel', cancelId: 3 })
  })

  it('a show gone from the library offers Choose seasons, and its seasons can be ticked again', () => {
    expect(showRowState({ ...facts({ availability: 'DELETED' }), seasons: null })).toMatchObject({ status: 'gone', action: 'chooseSeasons' })
    const tv: TvDetails = { id: 1, seasons: [{ seasonNumber: 1 }, { seasonNumber: 2 }], mediaInfo: { status: 7, seasons: [{ seasonNumber: 1, status: 7 }] } }
    const rows = seasonRows(tv, false)
    expect(rows.map((r) => [r.n, r.status, r.locked])).toEqual([
      [1, 'gone', false],
      [2, 'none', false],
    ])
  })

  it('shows Play for a film in the library, and no button when there is nothing to play', () => {
    expect(filmRowState(facts({ availability: 'AVAILABLE', playable: true }))).toMatchObject({ status: 'library', action: 'play' })
    expect(filmRowState(facts({ availability: 'AVAILABLE' }))).toMatchObject({ status: 'library', action: null })
  })

  it('lets the person cancel their own request while it waits', () => {
    const row = filmRowState(facts({ availability: 'PENDING', requests: [req(3, 1, ME)] }))
    expect(row).toMatchObject({ status: 'waiting', action: 'cancel', by: 'you', cancelId: 3 })
    expect(row.askedAt).toBe('2026-12-04T10:00:00.000Z')
  })

  it("says someone else asked when the wait is not the person's own", () => {
    expect(filmRowState(facts({ availability: 'PENDING', requests: [req(4, 1, OTHER)] }))).toMatchObject({ status: 'waiting', action: null, by: 'other' })
    // Seerr's media status alone (the person's requests did not name it)
    expect(filmRowState(facts({ availability: 'PENDING' }))).toMatchObject({ status: 'waiting', action: null, by: 'other' })
  })

  it('shows approved without a button, with who asked', () => {
    expect(filmRowState(facts({ availability: 'PROCESSING' }))).toMatchObject({ status: 'approved', action: null, by: 'other' })
    expect(filmRowState(facts({ availability: 'PROCESSING', requests: [req(5, 2, ME)] }))).toMatchObject({ status: 'approved', by: 'you' })
  })

  it('shows declined and failed without a button, from the latest own request', () => {
    expect(filmRowState(facts({ requests: [req(6, 3, ME)] }))).toMatchObject({ status: 'declined', action: null })
    expect(filmRowState(facts({ requests: [req(7, 4, ME)] }))).toMatchObject({ status: 'failed', action: null })
    expect(filmRowState(facts({ availability: 'BLOCKLISTED' }))).toMatchObject({ status: 'declined', action: null })
    // the newest request decides: declined first, asked again later and waiting
    expect(filmRowState(facts({ availability: 'PENDING', requests: [req(1, 3, ME), req(8, 1, ME)] }))).toMatchObject({ status: 'waiting', action: 'cancel', cancelId: 8 })
  })

  it('never offers Cancel for a request that is already approved', () => {
    expect(filmRowState(facts({ availability: 'PROCESSING', requests: [req(5, 2, ME)] })).action).toBeNull()
  })
})

const season = (n: number, episodes = 8) => ({ seasonNumber: n, episodeCount: episodes })

/** Harbor Lights on the board: S1 in the library, S2 waiting (asked by the person), S3 and S4 open; specials ignored. */
const harbor: TvDetails = {
  id: 100,
  name: 'Harbor Lights',
  seasons: [season(0, 3), season(1, 10), season(2), season(3), season(4, 6)],
  mediaInfo: {
    status: 4,
    seasons: [
      { seasonNumber: 1, status: 5 },
      { seasonNumber: 2, status: 2 },
    ],
    requests: [req(20, 1, ME, { seasons: [{ seasonNumber: 2, status: 1 }] })],
  },
}

describe('seasonRows', () => {
  it('locks seasons in the library or requested, leaves the rest open, and skips the specials', () => {
    const rows = seasonRows(harbor, false)
    expect(rows.map((r) => [r.n, r.status, r.locked, r.episodes])).toEqual([
      [1, 'library', true, 10],
      [2, 'waiting', true, 8],
      [3, 'none', false, 8],
      [4, 'none', false, 6],
    ])
    expect(requestableSeasons(rows)).toEqual([3, 4])
    expect(rows.filter(seasonTicked).map((r) => r.n)).toEqual([1, 2])
    expect(seasonCount(harbor)).toBe(4)
  })

  it('reads approved, partly available and blocklisted seasons; declined and failed ones can be asked again', () => {
    const tv: TvDetails = {
      seasons: [season(1), season(2), season(3), season(4), season(5)],
      mediaInfo: {
        seasons: [
          { seasonNumber: 1, status: 4 },
          { seasonNumber: 2, status: 3 },
          { seasonNumber: 5, status: 6 },
        ],
        requests: [req(30, 3, OTHER, { seasons: [{ seasonNumber: 3, status: 3 }] }), req(31, 4, ME, { seasons: [{ seasonNumber: 4, status: 4 }] })],
      },
    }
    const rows = seasonRows(tv, false)
    expect(rows.map((r) => [r.status, r.locked])).toEqual([
      ['partly', true],
      ['approved', true],
      ['declined', false],
      ['failed', false],
      ['declined', true],
    ])
    // a refused (blocklisted) season is locked but not drawn ticked
    expect(seasonTicked(rows[4])).toBe(false)
  })

  it('a pending request beats a declined one for the same season', () => {
    const tv: TvDetails = {
      seasons: [season(1)],
      mediaInfo: { requests: [req(1, 3, ME, { seasons: [{ seasonNumber: 1, status: 3 }] }), req(2, 1, ME, { seasons: [{ seasonNumber: 1, status: 1 }] })] },
    }
    expect(seasonRows(tv, false)[0]).toMatchObject({ status: 'waiting', locked: true })
  })

  it('keeps 4K and normal requests apart', () => {
    const tv: TvDetails = {
      seasons: [season(1)],
      mediaInfo: { seasons: [{ seasonNumber: 1, status: 5, status4k: 1 }], requests: [req(1, 1, ME, { is4k: true, seasons: [{ seasonNumber: 1, status: 1 }] })] },
    }
    expect(seasonRows(tv, false)[0].status).toBe('library')
    expect(seasonRows(tv, true)[0].status).toBe('waiting')
  })
})

describe('season selection', () => {
  const rows = seasonRows(harbor, false)

  it('"All seasons" is off, a dash, or on over the requestable seasons only', () => {
    expect(allSeasonsState(rows, new Set())).toBe('off')
    expect(allSeasonsState(rows, new Set([3]))).toBe('mixed')
    expect(allSeasonsState(rows, new Set([3, 4]))).toBe('on')
    // locked seasons never count
    expect(allSeasonsState(rows, new Set([1, 2]))).toBe('off')
    expect(allSeasonsState(rows.filter((r) => r.locked), new Set())).toBe('on')
  })

  it('pressing "All seasons" ticks every open season, then clears them', () => {
    expect([...toggleAllSeasons(rows, new Set([3]))]).toEqual([3, 4])
    expect([...toggleAllSeasons(rows, new Set([3, 4]))]).toEqual([])
  })

  it('a locked season does not change', () => {
    expect([...toggleSeasonRow(rows, 1, new Set())]).toEqual([])
    expect([...toggleSeasonRow(rows, 3, new Set())]).toEqual([3])
    expect([...toggleSeasonRow(rows, 3, new Set([3, 4]))]).toEqual([4])
  })

  it('starts with the asked-for seasons that are still open, or all of them for whole-show services', () => {
    expect([...initialSeasons(rows)]).toEqual([])
    expect([...initialSeasons(rows, [2, 3])]).toEqual([3])
    expect([...initialSeasons(rows, [], false)]).toEqual([3, 4])
  })
})

describe('showRowState', () => {
  const rows = seasonRows(harbor, false)

  it('offers Choose seasons for a show nobody asked for', () => {
    expect(showRowState({ ...facts({}), seasons: null })).toMatchObject({ status: 'none', action: 'chooseSeasons' })
  })

  it('offers Request more seasons while a partly available show has seasons left', () => {
    const row = showRowState({ ...facts({ availability: 'PARTIALLY_AVAILABLE', playable: true }), seasons: rows })
    expect(row).toMatchObject({ status: 'partly', action: 'requestMore', seasonsInLibrary: [1] })
    const allTaken = rows.map((r) => ({ ...r, locked: true }))
    expect(showRowState({ ...facts({ availability: 'PARTIALLY_AVAILABLE', playable: true }), seasons: allTaken }).action).toBe('play')
  })

  it('waits for the details before offering more seasons', () => {
    expect(showRowState({ ...facts({ availability: 'PROCESSING' }), seasons: null }).action).toBeNull()
    expect(showRowState({ ...facts({ availability: 'PROCESSING' }), seasons: rows }).action).toBe('requestMore')
  })

  it("cancels the person's own waiting request first", () => {
    expect(showRowState({ ...facts({ availability: 'PENDING', requests: [req(20, 1, ME)] }), seasons: rows })).toMatchObject({
      status: 'waiting',
      action: 'cancel',
      cancelId: 20,
    })
  })

  it('a whole show in the library plays', () => {
    expect(showRowState({ ...facts({ availability: 'AVAILABLE', playable: true }), seasons: rows })).toMatchObject({ status: 'library', action: 'play' })
  })

  it('declined and failed shows have no button', () => {
    expect(showRowState({ ...facts({ requests: [req(1, 3, ME)] }), seasons: rows }).action).toBeNull()
    expect(showRowState({ ...facts({ requests: [req(1, 4, ME)] }), seasons: rows })).toMatchObject({ status: 'failed', action: null })
  })
})

describe('requestRowState ("Your requests")', () => {
  it('a completed request whose title is gone offers Request again, unless a newer request is open', () => {
    const film = req(1, 5, ME, { type: 'movie', media: { tmdbId: 3, status: 7 } })
    expect(requestRowState(film, ME, false)).toMatchObject({ status: 'gone', action: 'request', by: 'you' })
    expect(requestRowState(film, ME, false, true)).toMatchObject({ status: 'gone', action: null })
    const show = req(2, 5, ME, { type: 'tv', media: { tmdbId: 4, status: 7 }, seasons: [{ seasonNumber: 1, status: 5 }] })
    expect(requestRowState(show, ME, false)).toMatchObject({ status: 'gone', action: 'chooseSeasons' })
    // still there: Play as before
    expect(requestRowState({ ...film, media: { tmdbId: 3, status: 5 } }, ME, true)).toMatchObject({ status: 'library', action: 'play' })
  })

  it('maps the request status first', () => {
    expect(requestRowState(req(1, 1, ME), ME, false)).toMatchObject({ status: 'waiting', action: 'cancel', cancelId: 1 })
    expect(requestRowState(req(1, 3, ME), ME, false)).toMatchObject({ status: 'declined', action: null })
    expect(requestRowState(req(1, 4, ME), ME, false)).toMatchObject({ status: 'failed', action: null })
  })

  it('then what became of the title', () => {
    expect(requestRowState(req(1, 2, ME, { media: { status: 3 } }), ME, false)).toMatchObject({ status: 'approved', action: null })
    expect(requestRowState(req(1, 2, ME, { media: { status: 5 } }), ME, true)).toMatchObject({ status: 'library', action: 'play' })
    expect(requestRowState(req(1, 5, ME, { media: { status: 5 } }), ME, false)).toMatchObject({ status: 'library', action: null })
    expect(requestRowState(req(1, 2, ME, { media: { status: 4 } }), ME, true)).toMatchObject({ status: 'partly', action: 'play' })
    // a show request whose seasons are all complete is in the library, whatever the whole show says
    expect(requestRowState(req(1, 2, ME, { type: 'tv', media: { status: 4 }, seasons: [{ seasonNumber: 2, status: 5 }] }), ME, true).status).toBe('library')
    // its season still on the way while another season is there: on its way, not "partly available"
    expect(requestRowState(req(1, 2, ME, { type: 'tv', media: { status: 4 }, seasons: [{ seasonNumber: 2, status: 2 }] }), ME, true)).toMatchObject({
      status: 'approved',
      action: null,
    })
    // the 4K copy's status for a 4K request
    expect(requestRowState(req(1, 2, ME, { is4k: true, media: { status: 5, status4k: 3 } }), ME, true).status).toBe('approved')
  })

  it("never offers Cancel on someone else's request", () => {
    expect(requestRowState(req(1, 1, OTHER), ME, false)).toMatchObject({ status: 'waiting', action: null, cancelId: null })
  })

  it('lists the seasons a request names, in order, without the specials', () => {
    expect(requestSeasonNumbers(req(1, 1, ME, { seasons: [{ seasonNumber: 3 }, { seasonNumber: 0 }, { seasonNumber: 1 }, { seasonNumber: 3 }] }))).toEqual([1, 3])
  })
})
