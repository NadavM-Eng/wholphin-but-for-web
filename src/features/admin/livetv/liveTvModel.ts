// Pure rules of the admin Live TV page: which tuner a channel comes from, each tuner's channel count and state, each guide provider's name and mapped count, channels without a guide, the channel-mapping draft, categories and guide days.
import type { ChannelMappingOptionsDto, FileSystemEntryInfo, ListingsProviderInfo, NameIdPair, NameValuePair, TunerHostInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { jellyfinMd5Guid } from './md5'

export const TUNER_HDHOMERUN = 'hdhomerun'
export const TUNER_M3U = 'm3u'
export const PROVIDER_XMLTV = 'xmltv'
export const PROVIDER_SD = 'SchedulesDirect'

/** The `livetv` configuration fields the Recording settings panel edits (the page's draft saves only these). */
export const RECORDING_FIELDS = [
  'GuideDays',
  'RecordingPath',
  'MovieRecordingPath',
  'SeriesRecordingPath',
  'PrePaddingSeconds',
  'PostPaddingSeconds',
  'RecordingPostProcessor',
  'RecordingPostProcessorArguments',
  'EnableRecordingSubfolders',
  'EnableOriginalAudioWithEncodedRecordings',
  'SaveRecordingNFO',
  'SaveRecordingImages',
] as const
export type RecordingField = (typeof RECORDING_FIELDS)[number]
export const isRecordingField = (k: string): k is RecordingField => (RECORDING_FIELDS as readonly string[]).includes(k)

/** "Auto" (empty) and 1 to 14 days, as the server's DVR page offers. */
export const GUIDE_DAYS: readonly number[] = Array.from({ length: 14 }, (_, i) => i + 1)

/** Same type name, any case ("SchedulesDirect", "schedulesdirect"). */
export const sameType = (a: string | null | undefined, b: string) => (a ?? '').toLowerCase() === b.toLowerCase()

/**
 * The start every channel id of this tuner has on the server: `m3u_` + the Guid of the MD5 of the playlist address
 * (BaseTunerHost.GetFullChannelIdPrefix); HDHomeRun ids carry no tuner part (`hdhr_` + guide number), so every
 * HDHomeRun shares one start. Null for other tuner types (a plugin's).
 */
export function channelIdPrefix(tuner: TunerHostInfo): string | null {
  if (sameType(tuner.Type, TUNER_M3U)) return `m3u_${jellyfinMd5Guid(tuner.Url ?? '')}`
  if (sameType(tuner.Type, TUNER_HDHOMERUN)) return 'hdhr_'
  return null
}

/** "101 Test News 24" → number 101, name "Test News 24" (the server puts the number before the name). */
export function splitChannelName(full: string | null | undefined): { number: string; name: string } {
  const text = (full ?? '').trim()
  const m = /^(\d+(?:[.-]\d+)?)\s+(.+)$/.exec(text)
  return m ? { number: m[1], name: m[2] } : { number: '', name: text }
}

/** What a person reads for a tuner's address: an HDHomeRun's plain IP, else the playlist's address or path. */
export function tunerAddress(tuner: TunerHostInfo): string {
  const url = tuner.Url ?? ''
  return sameType(tuner.Type, TUNER_HDHOMERUN) ? url.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : url
}

/** The last part of a path or address, without a query ("https://x/epg/guide.xml?k=1" → "guide.xml"). */
export function lastPart(path: string): string {
  const clean = path.split(/[?#]/)[0].replace(/[\\/]+$/, '')
  const parts = clean.split(/[\\/]/)
  return parts[parts.length - 1] || clean
}

/** A provider's name: XMLTV has none, so its file's name; Schedules Direct its lineup. */
export function providerName(p: ListingsProviderInfo): string {
  if (sameType(p.Type, PROVIDER_SD)) return p.ListingsId || p.Username || 'Schedules Direct'
  return lastPart(p.Path ?? '') || p.Type || ''
}

/** One reading of a provider's channel list (`/LiveTv/ChannelMappingOptions`): null while loading, 'failed' when it could not be read. */
export type MappingReading = ChannelMappingOptionsDto | null | 'failed'

/** The tuners a provider covers: all, or the ones it names. */
export function coveredTunerIds(provider: ListingsProviderInfo, tuners: readonly TunerHostInfo[]): string[] {
  const ids = tuners.map((t) => t.Id ?? '').filter(Boolean)
  return provider.EnableAllTuners ? ids : ids.filter((id) => (provider.EnabledTuners ?? []).includes(id))
}

export type TunerState = 'online' | 'silent' | 'unknown' | 'checking'

export interface TunerRow {
  tuner: TunerHostInfo
  /** Channels read from it; null when unknown (no provider reads it, or several HDHomeRuns share one id start). */
  channels: number | null
  /** online: channels were read; silent: it was read and gave none (not answering, or an empty list). */
  state: TunerState
}

export interface ProviderRow {
  provider: ListingsProviderInfo
  /** Tuner channels with a guide channel; null until read. */
  mapped: number | null
  /** Tuner channels it covers; null until read. */
  channels: number | null
  failed: boolean
}

export interface LiveTvSummary {
  tuners: TunerRow[]
  providers: ProviderRow[]
  /** Tuners read and silent. */
  offline: number
  /** Distinct tuner channels the providers read, and how many have a guide channel in at least one provider. */
  readChannels: number
  withGuide: number
  /** Channels read without a guide channel; the provider to map them in. */
  withoutGuide: number
  mapIn: string | null
  /** Some provider is still being read. */
  loading: boolean
}

/** Puts the providers' channel lists together into the tuners' and providers' figures. */
export function summarize(tuners: readonly TunerHostInfo[], providers: readonly ListingsProviderInfo[], readings: ReadonlyMap<string, MappingReading>): LiveTvSummary {
  const channelProviders = new Map<string, Set<string>>()
  const guided = new Set<string>()
  const covered = new Set<string>()
  const pending = new Set<string>()
  const providerRows: ProviderRow[] = providers.map((p) => {
    const reading = readings.get(p.Id ?? '') ?? null
    const coveredIds = coveredTunerIds(p, tuners)
    if (reading === null) coveredIds.forEach((id) => pending.add(id))
    if (reading === null || reading === 'failed') return { provider: p, mapped: null, channels: null, failed: reading === 'failed' }
    coveredIds.forEach((id) => covered.add(id))
    let mapped = 0
    for (const c of reading.TunerChannels ?? []) {
      const id = c.Id ?? ''
      if (!id) continue
      if (!channelProviders.has(id)) channelProviders.set(id, new Set())
      if (c.ProviderChannelId) {
        mapped++
        guided.add(id)
      } else channelProviders.get(id)?.add(p.Id ?? '')
    }
    return { provider: p, mapped, channels: reading.TunerChannels?.length ?? 0, failed: false }
  })

  const prefixes = tuners.map(channelIdPrefix)
  const allIds = [...channelProviders.keys()]
  const tunerRows: TunerRow[] = tuners.map((t, i) => {
    const id = t.Id ?? ''
    const prefix = prefixes[i]
    const shared = prefix != null && prefixes.filter((p) => p === prefix).length > 1
    if (!covered.has(id)) return { tuner: t, channels: null, state: pending.has(id) ? 'checking' : 'unknown' }
    if (prefix == null || shared) {
      // the count cannot be split between tuners; whether any of them answered is all we know
      const any = prefix != null && allIds.some((c) => c.startsWith(prefix))
      return { tuner: t, channels: null, state: any ? 'online' : prefix == null ? 'unknown' : 'silent' }
    }
    const n = allIds.filter((c) => c.startsWith(prefix)).length
    return { tuner: t, channels: n, state: n > 0 ? 'online' : 'silent' }
  })

  const unguided = allIds.filter((id) => !guided.has(id))
  // map them where most of them are offered
  const votes = new Map<string, number>()
  for (const id of unguided) for (const p of channelProviders.get(id) ?? []) votes.set(p, (votes.get(p) ?? 0) + 1)
  const mapIn = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null

  return {
    tuners: tunerRows,
    providers: providerRows,
    offline: tunerRows.filter((r) => r.state === 'silent').length,
    readChannels: allIds.length,
    withGuide: guided.size,
    withoutGuide: unguided.length,
    mapIn,
    loading: providerRows.some((r) => r.mapped === null && !r.failed),
  }
}

/** The note under the providers turns into a warning from this share of channels without a guide. */
export const UNGUIDED_WARN_SHARE = 0.1

export const unguidedIsWarning = (without: number, total: number) => total > 0 && without / total >= UNGUIDED_WARN_SHARE

/** "movie|film" ⇄ ["movie", "film"], as the server's XMLTV page writes categories. */
export const splitCategories = (text: string): string[] =>
  text
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
export const joinCategories = (list: readonly string[] | null | undefined): string => (list ?? []).join('|')

/** The server's channel-name match (EmbyTV NormalizeName): spaces and dashes dropped, case ignored. */
export const normalizeChannelName = (s: string) => s.replace(/[\s-]/g, '').toLowerCase()

export interface MappingRow {
  id: string
  number: string
  name: string
  /** The guide channel the server matches without a hand-made mapping (by name), or null. */
  auto: string | null
  /** The tuners' channel id starts with this tuner's id start (for the tuner filter). */
  tunerId: string | null
}

export interface MappingModel {
  rows: MappingRow[]
  /** Hand-made mappings of the listed channels as the server has them: tuner channel id → guide channel id. */
  initial: ReadonlyMap<string, string>
  guide: NameIdPair[]
  providerName: string
}

/** The rows of the mapping dialog from the server's mapping options. */
export function mappingModel(options: ChannelMappingOptionsDto, tuners: readonly TunerHostInfo[]): MappingModel {
  const explicit = new Map<string, string>()
  for (const m of options.Mappings ?? []) if (m.Name && m.Value) explicit.set(m.Name, m.Value)
  const guide = [...(options.ProviderChannels ?? [])].filter((c) => c.Id).sort((a, b) => (a.Name ?? '').localeCompare(b.Name ?? '', undefined, { sensitivity: 'base' }))
  const byName = new Map<string, string>()
  for (const g of guide) {
    const key = normalizeChannelName(g.Name ?? '')
    if (key && !byName.has(key)) byName.set(key, g.Id as string)
  }
  const prefixes = tuners.map((t) => ({ id: t.Id ?? '', prefix: channelIdPrefix(t) }))
  const rows: MappingRow[] = (options.TunerChannels ?? [])
    .filter((c) => c.Id)
    .map((c) => {
      const id = c.Id as string
      const { number, name } = splitChannelName(c.Name)
      const own = prefixes.filter((p) => p.prefix && id.startsWith(p.prefix))
      // without a hand-made mapping the server's own answer is the automatic one; with one, match the name as it would
      const auto = explicit.has(id) ? (byName.get(normalizeChannelName(name)) ?? null) : (c.ProviderChannelId ?? null)
      return { id, number, name, auto, tunerId: own.length === 1 ? own[0].id : null }
    })
  const listed = new Set(rows.map((r) => r.id))
  const initial = new Map([...explicit].filter(([k]) => listed.has(k)))
  return { rows, initial, guide, providerName: options.ProviderName ?? '' }
}

/** The guide channel a row shows: its hand-made mapping, else the automatic match, else '' (no guide). */
export const mappedValue = (row: MappingRow, draft: ReadonlyMap<string, string>): string => draft.get(row.id) ?? row.auto ?? ''

/** Chooses a guide channel for a row: the automatic one (or none when there is none) removes the hand-made mapping. */
export function chooseMapping(draft: ReadonlyMap<string, string>, row: MappingRow, value: string): Map<string, string> {
  const next = new Map(draft)
  if (value === (row.auto ?? '')) next.delete(row.id)
  else next.set(row.id, value)
  return next
}

export const sameMappings = (a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v)

/** Rows matched by name now (no hand-made mapping, an automatic match). */
export const matchedByName = (rows: readonly MappingRow[], draft: ReadonlyMap<string, string>) => rows.filter((r) => !draft.has(r.id) && r.auto != null).length

/** The provider's mapping list to save: the ones of channels not listed stay, the listed ones are the draft. */
export function mappingsToSave(serverMappings: readonly NameValuePair[] | null | undefined, rows: readonly MappingRow[], draft: ReadonlyMap<string, string>): NameValuePair[] {
  const listed = new Set(rows.map((r) => r.id))
  return [...(serverMappings ?? []).filter((m) => !listed.has(m.Name ?? '')), ...[...draft].map(([Name, Value]) => ({ Name, Value }))]
}

/** Rows a search and a filter leave: the search looks at the number and the name; `none` = without a guide when the dialog opened. */
export function filterMappingRows(rows: readonly MappingRow[], opened: ReadonlyMap<string, string>, query: string, filter: string): MappingRow[] {
  const q = query.trim().toLowerCase()
  return rows.filter((r) => {
    if (filter === 'none' && mappedValue(r, opened) !== '') return false
    if (filter.startsWith('tuner:') && r.tunerId !== filter.slice(6)) return false
    return q === '' || r.name.toLowerCase().includes(q) || r.number.startsWith(q)
  })
}

/** Schedules Direct countries (`/LiveTv/ListingProviders/SchedulesDirect/Countries`): regions of countries; region ZZZ is left out, sorted by name. */
export function sdCountries(data: unknown): { value: string; label: string; example: string }[] {
  if (!data || typeof data !== 'object') return []
  const out: { value: string; label: string; example: string }[] = []
  for (const [region, list] of Object.entries(data as Record<string, unknown>)) {
    if (region === 'ZZZ' || !Array.isArray(list)) continue
    for (const c of list as { fullName?: string; shortName?: string; postalCodeExample?: string }[]) {
      if (c.shortName) out.push({ value: c.shortName, label: c.fullName ?? c.shortName, example: c.postalCodeExample ?? '' })
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label))
}

/** Minutes ⇄ seconds of the padding fields (the server keeps seconds). */
export const toMinutes = (seconds: number | null | undefined) => Math.round((seconds ?? 0) / 60)

/** A tuner's form values with the server's defaults for a new one (TunerHostInfo's constructor). */
export function newTuner(type: string): TunerHostInfo {
  return {
    Type: type,
    Url: '',
    FriendlyName: '',
    ImportFavoritesOnly: false,
    AllowHWTranscoding: true,
    AllowFmp4TranscodingContainer: false,
    AllowStreamSharing: true,
    FallbackMaxStreamingBitrate: 30_000_000,
    EnableStreamLooping: false,
    TunerCount: 0,
    IgnoreDts: true,
    ReadAtNativeFramerate: false,
  }
}

export type FileEntry = { name: string; path: string; folder: boolean }

/** A folder's listing for the file picker: folders first, then files, each by name. */
export function fileChoices(list: readonly FileSystemEntryInfo[]): FileEntry[] {
  return list
    .filter((e) => e.Path)
    .map((e) => ({ name: e.Name || (e.Path as string), path: e.Path as string, folder: e.Type !== 'File' }))
    .sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}
