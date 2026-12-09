// Tests of the editor's draft: reading a title, writing it back, empty fields, dates and which fields a kind of title shows.
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { describe, expect, it } from 'vitest'
import { cleanList, dateOnly, dayToIso, draftOf, isDirty, itemOfDraft, showsField } from './metadataModel'

const movie: BaseItemDto = {
  Id: 'm1',
  Type: 'Movie',
  Name: 'Test Film',
  PremiereDate: '2020-05-17T00:00:00.0000000Z',
  Genres: ['Drama'],
  Studios: [{ Name: 'Studio A', Id: 's' }],
  People: [{ Name: 'Ann', Type: 'Actor', Role: 'Lead', Id: 'p' }],
  ProviderIds: { Imdb: 'tt1', Tmdb: '5' },
  Taglines: ['Hello'],
  CommunityRating: 7.5,
  Path: '/x/y.mkv',
}

describe('dates', () => {
  it('keeps the day only', () => {
    expect(dateOnly('2020-05-17T00:00:00.0000000Z')).toBe('2020-05-17')
    expect(dateOnly(null)).toBe('')
  })
  it('turns a day into midnight UTC and refuses junk', () => {
    expect(dayToIso('2020-05-17')).toBe('2020-05-17T00:00:00.000Z')
    expect(dayToIso('17/05/2020')).toBeNull()
    expect(dayToIso('')).toBeNull()
  })
})

describe('draft round trip', () => {
  it('writes back what it read and leaves the other fields alone', () => {
    const out = itemOfDraft(movie, draftOf(movie))
    expect(out.Path).toBe('/x/y.mkv')
    expect(out.Name).toBe('Test Film')
    expect(out.Genres).toEqual(['Drama'])
    expect(out.Studios).toEqual([{ Name: 'Studio A' }])
    expect(out.People).toEqual([{ Name: 'Ann', Type: 'Actor', Role: 'Lead' }])
    expect(out.PremiereDate).toBe('2020-05-17T00:00:00.000Z')
    expect(out.ProviderIds).toEqual({ Imdb: 'tt1', Tmdb: '5' })
    expect(out.CommunityRating).toBe(7.5)
    expect(isDirty(movie, draftOf(movie))).toBe(false)
  })
  it('empties cleared fields and drops blank provider ids', () => {
    const d = draftOf(movie)
    d.tagline = ''
    d.communityRating = ''
    d.providerIds = { Imdb: ' ', Tmdb: '9' }
    d.genres = ['Drama', 'drama', ' ']
    const out = itemOfDraft(movie, d)
    expect(out.Taglines).toEqual([])
    expect(out.CommunityRating).toBeNull()
    expect(out.ProviderIds).toEqual({ Tmdb: '9' })
    expect(out.Genres).toEqual(['Drama'])
    expect(isDirty(movie, d)).toBe(true)
  })
  it('only touches series fields on a series', () => {
    const d = draftOf(movie)
    d.status = 'Ended'
    expect(itemOfDraft(movie, d).Status).toBeUndefined()
    const series: BaseItemDto = { Type: 'Series', Name: 'S' }
    const ds = draftOf(series)
    ds.status = 'Ended'
    expect(itemOfDraft(series, ds).Status).toBe('Ended')
  })
})

describe('fields per kind', () => {
  it('shows index numbers only on episodes, seasons and songs', () => {
    expect(showsField('Episode', 'index')).toBe(true)
    expect(showsField('Movie', 'index')).toBe(false)
    expect(showsField('Season', 'parentIndex')).toBe(false)
  })
  it('lists are trimmed and unique', () => {
    expect(cleanList([' a ', 'A', '', 'b'])).toEqual(['a', 'b'])
  })
})
