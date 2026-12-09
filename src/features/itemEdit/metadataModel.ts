// The editable form of a title (a flat draft of strings and lists), how a draft is turned back into the DTO that is saved, and which fields each kind of title shows.
import type { BaseItemDto, BaseItemKind, MetadataField, PersonKind } from '@jellyfin/sdk/lib/generated-client/models'

export interface PersonDraft {
  name: string
  type: PersonKind
  role: string
}

export interface MetadataDraft {
  name: string
  originalTitle: string
  sortName: string
  communityRating: string
  criticRating: string
  officialRating: string
  customRating: string
  overview: string
  tagline: string
  productionYear: string
  premiereDate: string
  endDate: string
  dateCreated: string
  genres: string[]
  tags: string[]
  studios: string[]
  people: PersonDraft[]
  providerIds: Record<string, string>
  lockData: boolean
  lockedFields: MetadataField[]
  language: string
  country: string
  indexNumber: string
  parentIndexNumber: string
  status: string
  airDays: string[]
  airTime: string
  displayOrder: string
}

/** The kinds of title the editor can open (Live TV channels, programs and recordings are the server's own). */
const NOT_EDITABLE = new Set<string>(['TvChannel', 'LiveTvChannel', 'LiveTvProgram', 'Program', 'Recording', 'UserView', 'Playlist'])

export function isEditableType(type: BaseItemKind | string | null | undefined): boolean {
  return !!type && !NOT_EDITABLE.has(type)
}

export type FieldKey =
  | 'originalTitle'
  | 'sortName'
  | 'ratings'
  | 'tagline'
  | 'dates'
  | 'endDate'
  | 'people'
  | 'studios'
  | 'genres'
  | 'tags'
  | 'index'
  | 'parentIndex'
  | 'series'
  | 'locks'
  | 'language'

const NO_PEOPLE = new Set(['Person', 'Genre', 'MusicGenre', 'Studio', 'Season', 'Episode', 'Audio', 'Photo', 'PhotoAlbum', 'Folder', 'CollectionFolder'])

/** Whether a field makes sense for this kind of title (jellyfin-web hides the same ones). */
export function showsField(type: string | null | undefined, field: FieldKey): boolean {
  const t = type ?? ''
  switch (field) {
    case 'people':
      return !NO_PEOPLE.has(t) || t === 'Episode'
    case 'studios':
      return !['Person', 'Genre', 'MusicGenre', 'Studio', 'Photo', 'PhotoAlbum'].includes(t)
    case 'ratings':
    case 'tagline':
      return !['Person', 'Genre', 'MusicGenre', 'Studio', 'Photo', 'PhotoAlbum', 'Audio', 'MusicAlbum', 'MusicArtist'].includes(t)
    case 'endDate':
      return t === 'Series' || t === 'Person'
    case 'series':
      return t === 'Series'
    case 'index':
      return t === 'Episode' || t === 'Season' || t === 'Audio'
    case 'parentIndex':
      return t === 'Episode' || t === 'Audio'
    case 'genres':
      return !['Person', 'Genre', 'MusicGenre', 'Studio'].includes(t)
    case 'originalTitle':
    case 'sortName':
    case 'dates':
    case 'tags':
    case 'locks':
    case 'language':
      return true
  }
}

export const STATUSES = ['Continuing', 'Ended', 'Unreleased'] as const
export const DISPLAY_ORDERS = ['Aired', 'Absolute', 'DVD', 'AiredEpisodeOrder', 'Digital', 'StoryArc', 'Production', 'TV'] as const
export const AIR_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
export const LOCKABLE_FIELDS: readonly MetadataField[] = ['Name', 'Overview', 'Genres', 'Studios', 'Tags', 'Cast', 'Runtime', 'OfficialRating', 'ProductionLocations']
export const PERSON_KINDS: readonly PersonKind[] = ['Actor', 'Director', 'Composer', 'Writer', 'GuestStar', 'Producer', 'Conductor', 'Lyricist', 'Arranger', 'Engineer', 'Mixer', 'Remixer', 'Creator', 'Artist', 'AlbumArtist', 'Author', 'Illustrator', 'Penciller', 'Inker', 'Colorist', 'Letterer', 'CoverArtist', 'Editor', 'Translator']

/** `2024-03-05T00:00:00.0000000Z` to `2024-03-05` (dates are the day in UTC, as the server keeps them). */
export function dateOnly(iso: string | null | undefined): string {
  if (!iso) return ''
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso)
  return m?.[1] ?? ''
}

/** `2024-03-05` to the midnight-UTC time the server stores; an empty or invalid day is no date. */
export function dayToIso(day: string): string | null {
  const d = day.trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null
  const ms = Date.parse(`${d}T00:00:00.000Z`)
  return Number.isNaN(ms) ? null : new Date(ms).toISOString()
}

const text = (v: string | null | undefined) => v ?? ''
const num = (v: number | null | undefined) => (v == null ? '' : String(v))

export function draftOf(item: BaseItemDto): MetadataDraft {
  return {
    name: text(item.Name),
    originalTitle: text(item.OriginalTitle),
    sortName: text(item.ForcedSortName),
    communityRating: num(item.CommunityRating),
    criticRating: num(item.CriticRating),
    officialRating: text(item.OfficialRating),
    customRating: text(item.CustomRating),
    overview: text(item.Overview),
    tagline: text(item.Taglines?.[0]),
    productionYear: num(item.ProductionYear),
    premiereDate: dateOnly(item.PremiereDate),
    endDate: dateOnly(item.EndDate),
    dateCreated: dateOnly(item.DateCreated),
    genres: [...(item.Genres ?? [])],
    tags: [...(item.Tags ?? [])],
    studios: (item.Studios ?? []).map((s) => s.Name ?? '').filter(Boolean),
    people: (item.People ?? []).map((p) => ({ name: text(p.Name), type: p.Type ?? 'Actor', role: text(p.Role) })),
    providerIds: Object.fromEntries(Object.entries(item.ProviderIds ?? {}).filter((e): e is [string, string] => typeof e[1] === 'string')),
    lockData: item.LockData ?? false,
    lockedFields: [...(item.LockedFields ?? [])],
    language: text(item.PreferredMetadataLanguage),
    country: text(item.PreferredMetadataCountryCode),
    indexNumber: num(item.IndexNumber),
    parentIndexNumber: num(item.ParentIndexNumber),
    status: text(item.Status),
    airDays: [...(item.AirDays ?? [])],
    airTime: text(item.AirTime),
    displayOrder: text(item.DisplayOrder),
  }
}

const orNull = (v: string) => (v.trim() === '' ? null : v.trim())

function numberOrNull(v: string, integer: boolean): number | null {
  const s = v.trim().replace(',', '.')
  if (s === '') return null
  const n = integer ? Number.parseInt(s, 10) : Number.parseFloat(s)
  return Number.isFinite(n) ? n : null
}

/** Cleans a list the way the editor shows it: trimmed, no empties, no repeats (letter case ignored). */
export function cleanList(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of values) {
    const v = raw.trim()
    const k = v.toLowerCase()
    if (!v || seen.has(k)) continue
    seen.add(k)
    out.push(v)
  }
  return out
}

/** The saved DTO: the title as it was read, with only the editor's fields replaced (everything else is sent back unchanged). */
export function itemOfDraft(original: BaseItemDto, d: MetadataDraft): BaseItemDto {
  const type = original.Type
  const out: BaseItemDto = {
    ...original,
    Name: d.name.trim(),
    OriginalTitle: orNull(d.originalTitle),
    ForcedSortName: orNull(d.sortName),
    CommunityRating: numberOrNull(d.communityRating, false),
    CriticRating: numberOrNull(d.criticRating, false),
    OfficialRating: orNull(d.officialRating),
    CustomRating: orNull(d.customRating),
    Overview: orNull(d.overview),
    Taglines: orNull(d.tagline) ? [d.tagline.trim()] : [],
    ProductionYear: numberOrNull(d.productionYear, true),
    PremiereDate: dayToIso(d.premiereDate),
    DateCreated: dayToIso(d.dateCreated) ?? original.DateCreated,
    Genres: cleanList(d.genres),
    Tags: cleanList(d.tags),
    Studios: cleanList(d.studios).map((Name) => ({ Name })),
    People: d.people.filter((p) => p.name.trim()).map((p) => ({ Name: p.name.trim(), Type: p.type, Role: orNull(p.role) })),
    ProviderIds: Object.fromEntries(Object.entries(d.providerIds).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v !== '')),
    LockData: d.lockData,
    LockedFields: d.lockedFields,
    PreferredMetadataLanguage: orNull(d.language),
    PreferredMetadataCountryCode: orNull(d.country),
  }
  if (showsField(type, 'endDate')) out.EndDate = dayToIso(d.endDate)
  if (showsField(type, 'index')) out.IndexNumber = numberOrNull(d.indexNumber, true)
  if (showsField(type, 'parentIndex')) out.ParentIndexNumber = numberOrNull(d.parentIndexNumber, true)
  if (showsField(type, 'series')) {
    out.Status = orNull(d.status)
    out.AirDays = d.airDays as BaseItemDto['AirDays']
    out.AirTime = orNull(d.airTime)
    out.DisplayOrder = orNull(d.displayOrder)
  }
  return out
}

/** Whether the draft differs from the title it was made from (drives the Save bar). */
export function isDirty(original: BaseItemDto, d: MetadataDraft): boolean {
  return JSON.stringify(draftOf(original)) !== JSON.stringify(d)
}
