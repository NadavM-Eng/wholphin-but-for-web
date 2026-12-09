// Tests the check of Seerr's "in your library" against the person's library listing: unlisted (gone or ghost) ids become Deleted, titles listed again get their new id, the listing is shared and cached, and Seerr's refusals are named.
import type { Api } from '@jellyfin/sdk'
import { describe, expect, it, vi } from 'vitest'

const getItems = vi.fn()
vi.mock('@jellyfin/sdk/lib/utils/api/library-api', () => ({ getLibraryApi: () => ({ getItems }) }))

const { SeerrError } = await import('./client')
const { madeRequest, requestRefusal } = await import('./endpoints')
const { buildIndex, checkLibrary, collectMedia, jellyfinLookup, INDEX_TTL_MS } = await import('./libraryCheck')
type LibraryLookup = import('./libraryCheck').LibraryLookup
import type { MediaRequest, MovieDetails, SearchResult, TvDetails } from './types'

const ID = (n: number) => n.toString(16).padStart(32, '0')

type It = { Id: string; Type: 'Movie' | 'Series'; tmdb?: number; tvdb?: number; virtual?: boolean }
const listing = (items: It[]) =>
  items.map((i) => ({ Id: i.Id, Type: i.Type, LocationType: i.virtual ? 'Virtual' : 'FileSystem', ProviderIds: { ...(i.tmdb ? { Tmdb: String(i.tmdb) } : {}), ...(i.tvdb ? { Tvdb: String(i.tvdb) } : {}) } }))

/** A lookup whose libraries list exactly these items. */
const lookup = (items: It[], episodes: Record<string, string> = {}): LibraryLookup & { index: ReturnType<typeof vi.fn>; seriesOf: ReturnType<typeof vi.fn> } => ({
  index: vi.fn(async () => buildIndex(listing(items) as never)),
  seriesOf: vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, episodes[id] ?? null]))),
})
const film = (n: number, tmdb = n): It => ({ Id: ID(n), Type: 'Movie', tmdb })

describe('collectMedia', () => {
  it('finds the media records of search results, details and requests, with the kind of title around them', () => {
    const answer = {
      results: [
        { id: 1, mediaType: 'movie', title: 'Harbor at Night', mediaInfo: { tmdbId: 1, status: 5, jellyfinMediaId: ID(1) } },
        { id: 2, mediaType: 'person', name: 'Somebody' },
      ],
    }
    const found = collectMedia(answer)
    expect(found).toHaveLength(1)
    expect(found[0].kind).toBe('movie')
    const request = { id: 9, type: 'tv', media: { tmdbId: 4, status: 5, jellyfinMediaId: ID(4) } }
    expect(collectMedia({ results: [request] })[0].kind).toBe('tv')
  })
})

describe('checkLibrary', () => {
  it('leaves a title the libraries list alone', async () => {
    const movie: MovieDetails = { id: 1, title: 'Still Here', mediaInfo: { tmdbId: 1, status: 5, jellyfinMediaId: ID(1) } }
    await checkLibrary(movie, undefined, lookup([film(1)]))
    expect(movie.mediaInfo).toMatchObject({ status: 5, jellyfinMediaId: ID(1) })
  })

  it('marks a film no library lists as Deleted, without an id (also a ghost Jellyfin still answers by id)', async () => {
    const movie: MovieDetails = { id: 1, title: 'Gone Film', mediaInfo: { tmdbId: 1, status: 5, jellyfinMediaId: ID(1) } }
    await checkLibrary(movie, undefined, lookup([film(2)]))
    expect(movie.mediaInfo).toMatchObject({ status: 7, jellyfinMediaId: null })
  })

  it('a film Seerr matched to an episode of a listed show stays in the library; one of an unlisted show does not', async () => {
    const movie: MovieDetails = { id: 1, title: 'Special', mediaInfo: { tmdbId: 1, status: 5, jellyfinMediaId: ID(1) } }
    const l = lookup([{ Id: ID(40), Type: 'Series' }], { [ID(1)]: ID(40) })
    await checkLibrary(movie, undefined, l)
    expect(movie.mediaInfo).toMatchObject({ status: 5, jellyfinMediaId: ID(1) })
    expect(l.seriesOf).toHaveBeenCalledWith([ID(1)])
    const other: MovieDetails = { id: 2, title: 'Orphan', mediaInfo: { tmdbId: 2, status: 5, jellyfinMediaId: ID(2) } }
    await checkLibrary(other, undefined, lookup([], { [ID(2)]: ID(41) }))
    expect(other.mediaInfo?.status).toBe(7)
  })

  it('a virtual placeholder does not count as in the library', async () => {
    const movie: MovieDetails = { id: 1, title: 'Placeholder', mediaInfo: { tmdbId: 1, status: 5, jellyfinMediaId: ID(1) } }
    await checkLibrary(movie, undefined, lookup([{ ...film(1), virtual: true }]))
    expect(movie.mediaInfo?.status).toBe(7)
  })

  it('marks a gone show and its available seasons Deleted (both lists)', async () => {
    const tv: TvDetails = {
      id: 2,
      name: 'Gone Show',
      firstAirDate: '2020-01-01',
      seasons: [{ seasonNumber: 1, status: 5 }, { seasonNumber: 2 }],
      mediaInfo: { tmdbId: 2, status: 4, jellyfinMediaId: ID(2), seasons: [{ seasonNumber: 1, status: 5 }, { seasonNumber: 2, status: 2 }] },
    }
    await checkLibrary(tv, undefined, lookup([]))
    expect(tv.mediaInfo?.status).toBe(7)
    expect(tv.mediaInfo?.seasons?.map((s) => s.status)).toEqual([7, 2])
    expect(tv.seasons?.map((s) => s.status)).toEqual([7, undefined])
  })

  it('uses the new id of a title listed again (by TMDB id; a show also by TVDB id), and fills a missing one', async () => {
    const movie: MovieDetails = { id: 1, title: 'Added Again', mediaInfo: { tmdbId: 1, status: 5, jellyfinMediaId: ID(1) } }
    await checkLibrary(movie, undefined, lookup([film(77, 1)]))
    expect(movie.mediaInfo).toMatchObject({ status: 5, jellyfinMediaId: ID(77) })
    const tv: TvDetails = { id: 3, name: 'Show', firstAirDate: '2020', mediaInfo: { tmdbId: 3, tvdbId: 30, status: 5, jellyfinMediaId: ID(3) } }
    await checkLibrary(tv, undefined, lookup([{ Id: ID(88), Type: 'Series', tvdb: 30 }]))
    expect(tv.mediaInfo?.jellyfinMediaId).toBe(ID(88))
    // a film with the same TMDB number is not the show
    const tv2: TvDetails = { id: 4, name: 'Other', firstAirDate: '2020', mediaInfo: { tmdbId: 4, status: 5, jellyfinMediaId: ID(4) } }
    await checkLibrary(tv2, undefined, lookup([film(99, 4)]))
    expect(tv2.mediaInfo?.status).toBe(7)
    // Seerr says available but kept no id: the listing's id
    const noId: MovieDetails = { id: 5, title: 'No Id', mediaInfo: { tmdbId: 5, status: 5 } }
    await checkLibrary(noId, undefined, lookup([film(55, 5)]))
    expect(noId.mediaInfo?.jellyfinMediaId).toBe(ID(55))
  })

  it('checks a 4K copy on its own', async () => {
    const movie: MovieDetails = {
      id: 1,
      title: 'Two Copies',
      mediaInfo: { tmdbId: 1, status: 5, status4k: 5, jellyfinMediaId: ID(1), jellyfinMediaId4k: ID(2) },
    }
    await checkLibrary(movie, undefined, lookup([film(1)]))
    expect(movie.mediaInfo).toMatchObject({ status: 5, jellyfinMediaId: ID(1), status4k: 7, jellyfinMediaId4k: null })
  })

  it('asks for the listing once per page of results, and not at all when nothing is said to be in the library', async () => {
    const results: SearchResult[] = [1, 2, 3].map((n) => ({ id: n, mediaType: 'movie', title: `T${n}`, mediaInfo: { tmdbId: n, status: 5, jellyfinMediaId: ID(n) } }))
    const l = lookup([film(1), film(2), film(3)])
    await checkLibrary({ results }, undefined, l)
    expect(l.index).toHaveBeenCalledTimes(1)
    // every id listed: no by-id call
    expect(l.seriesOf).not.toHaveBeenCalled()
    const none = lookup([])
    await checkLibrary({ results: [{ id: 9, mediaType: 'movie', title: 'New', mediaInfo: { tmdbId: 9, status: 2 } }] }, undefined, none)
    expect(none.index).not.toHaveBeenCalled()
  })

  it("keeps Seerr's answer when the listing can't be read", async () => {
    const movie: MovieDetails = { id: 1, title: 'X', mediaInfo: { tmdbId: 1, status: 5, jellyfinMediaId: ID(1) } }
    await checkLibrary(movie, undefined, { index: () => Promise.reject(new Error('offline')), seriesOf: async () => new Map() })
    expect(movie.mediaInfo).toMatchObject({ status: 5, jellyfinMediaId: ID(1) })
    // signed out: nothing to ask
    expect(await checkLibrary(movie, undefined, null)).toBe(movie)
  })

  it('a request whose title is gone: Deleted', async () => {
    const r: MediaRequest = { id: 3, status: 5, type: 'movie', media: { tmdbId: 5, status: 5, jellyfinMediaId: ID(5) } }
    await checkLibrary({ results: [r] }, undefined, lookup([]))
    expect(r.media).toMatchObject({ status: 7, jellyfinMediaId: null })
  })
})

describe('jellyfinLookup', () => {
  it('lists films and shows in pages, and reuses the listing for a minute (a failed one is not kept)', async () => {
    let t = 0
    getItems.mockReset()
    getItems.mockResolvedValueOnce({ data: { Items: listing([film(1)]), TotalRecordCount: 1 } })
    const l = jellyfinLookup({} as Api, 'u', () => t)
    expect([...(await l.index()).ids]).toEqual([ID(1)])
    await l.index()
    expect(getItems).toHaveBeenCalledTimes(1)
    expect(getItems.mock.calls[0][0]).toMatchObject({ includeItemTypes: ['Movie', 'Series'], recursive: true, fields: ['ProviderIds'] })
    t = INDEX_TTL_MS + 1
    getItems.mockRejectedValueOnce(new Error('offline'))
    await expect(l.index()).rejects.toThrow()
    getItems.mockResolvedValueOnce({ data: { Items: [], TotalRecordCount: 0 } })
    expect((await l.index()).ids.size).toBe(0)
    expect(getItems).toHaveBeenCalledTimes(3)
  })

  it('finds the show of an episode or season id, once a minute', async () => {
    getItems.mockReset()
    getItems.mockResolvedValueOnce({ data: { Items: [{ Id: ID(1), Type: 'Episode', SeriesId: ID(40) }, { Id: ID(2), Type: 'Movie' }] } })
    const l = jellyfinLookup({} as Api, 'u', () => 0)
    expect([...(await l.seriesOf([ID(1), ID(2), ID(3)]))]).toEqual([[ID(1), ID(40)], [ID(2), null], [ID(3), null]])
    await l.seriesOf([ID(1)])
    expect(getItems).toHaveBeenCalledTimes(1)
  })
})

describe('requestRefusal', () => {
  it('names the refusals a retry cannot fix', () => {
    expect(requestRefusal(new SeerrError(409, 'Request for this media already exists.'))).toBe('exists')
    expect(requestRefusal(new SeerrError(202, 'No seasons available to request'))).toBe('listed')
    expect(requestRefusal(new SeerrError(500, 'boom'))).toBeNull()
    expect(requestRefusal(new Error('x'))).toBeNull()
  })
})

describe('madeRequest', () => {
  it('a request Seerr closed at once because it still lists the film as in the library is a refusal', () => {
    expect(() => madeRequest({ id: 7, status: 2, type: 'movie', media: { tmdbId: 1, status: 5 } })).toThrow(SeerrError)
    try {
      madeRequest({ id: 7, status: 2, type: 'movie', media: { tmdbId: 1, status: 5 } })
    } catch (e) {
      expect(requestRefusal(e)).toBe('listed')
    }
    // a normal new request, and a show (Seerr answers 202 itself when no season is left)
    expect(madeRequest({ id: 8, status: 1, type: 'movie', media: { tmdbId: 2, status: 2 } }).id).toBe(8)
    expect(madeRequest({ id: 9, status: 1, type: 'tv', media: { tmdbId: 3, status: 4 } }).id).toBe(9)
    expect(() => madeRequest({ message: 'No seasons available to request' })).toThrow(SeerrError)
  })
})
