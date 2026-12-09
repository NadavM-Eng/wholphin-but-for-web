// Typed path builders for every route in routes.tsx. Never hand-build app URLs elsewhere.
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { useMemo } from 'react'
import { useNavigate, type NavigateOptions } from 'react-router'

type Query = Record<string, string | number | boolean | null | undefined>

function withQuery(path: string, query?: Query): string {
  if (!query) return path
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === false || v === '') continue
    q.set(k, v === true ? '1' : String(v))
  }
  const s = q.toString()
  return s ? `${path}?${s}` : path
}

const seg = (s: string) => encodeURIComponent(s)

/** Settings screens (upstream PreferenceScreenOption), lower-case in URLs. */
export type SettingsScreen =
  | 'basic'
  | 'screensaver'
  | 'skip_segments'
  | 'hdr_formats'

/** FilteredCollection parameters (Destination.FilteredCollection). */
export interface FilteredCollectionParams {
  /** GENRE or STUDIO */
  parentType: 'Genre' | 'Studio'
  /** genre/studio item id */
  filterId: string
  collectionType?: string | null
  recursive?: boolean
  /** `GetItemsFilter.includeItemTypes` of the destination (genre/studio tabs pass Movie or Series), comma-joined as `types`. */
  includeItemTypes?: readonly string[] | null
}

/** Location state accepted by /grid (Destination.ItemGrid). Pages read it with `useLocation().state`. */
export interface ItemGridState {
  /** i18n key or literal title */
  title: string
  titleIsKey?: boolean
  /** request kind understood by the grid page (e.g. 'favorites', 'person-items', 'similar') */
  request: string
  params?: Record<string, unknown>
  initialPosition?: number
}

export const nav = {
  // setup
  servers: (next?: string | null) => withQuery('/setup/servers', { next }),
  users: (next?: string | null) => withQuery('/setup/users', { next }),
  login: (opts: { username?: string; password?: boolean; pin?: boolean; next?: string | null } = {}) =>
    withQuery('/setup/login', { username: opts.username, mode: opts.pin ? 'pin' : opts.password ? 'password' : undefined, next: opts.next }),
  /** Web: sign-up with approval, and the page of the request this browser waits on. */
  signup: () => '/signup',
  /** Web: "Forgot your password?" for a name (the circle's, or the one typed). */
  /** "Forgot your password?"; the person's id when a circle was pressed (the sign-in pop-up matches on it: security review 4, Q4). */
  reset: (name?: string | null, id?: string | null) => withQuery('/reset', { name: name || undefined, id: id || undefined }),
  /** Web: the picture guides (open signed in or not; `fromSignIn` adds the sign-in page's extras), and one guide at a step (1-based). */
  help: (fromSignIn?: boolean) => withQuery('/help', { from: fromSignIn ? 'signin' : undefined }),
  helpGuide: (id: string, step?: number, fromSignIn?: boolean) =>
    withQuery(`/help/${seg(id)}`, { step: step && step > 1 ? step : undefined, from: fromSignIn ? 'signin' : undefined }),

  // shell
  home: () => '/',
  homeSettings: () => '/home/settings',
  moreHomeRow: (rowId: string | number, opts: { position?: number } = {}) =>
    withQuery(`/home/row/${seg(String(rowId))}`, { position: opts.position }),
  search: (query?: string) => withQuery('/search', { q: query }),
  favorites: () => '/favorites',
  item: (itemId: string, opts: { song?: string } = {}) => withQuery(`/item/${seg(itemId)}`, { song: opts.song }),
  /** Web, administrators: the item editor (features/itemEdit); `tab` = details (default), images, identify or manage. */
  itemEdit: (itemId: string, opts: { tab?: 'details' | 'images' | 'identify' | 'manage' } = {}) => withQuery(`/item/${seg(itemId)}/edit`, { tab: opts.tab === 'details' ? undefined : opts.tab }),
  /** SeriesOverview; season/episode are item ids (SeasonEpisodeIds) */
  series: (seriesId: string, opts: { season?: string | null; episode?: string | null } = {}) =>
    withQuery(`/series/${seg(seriesId)}`, { season: opts.season, episode: opts.episode }),
  library: (itemId: string, opts: { tab?: number | string } = {}) => withQuery(`/library/${seg(itemId)}`, { tab: opts.tab }),
  filtered: (itemId: string, p: FilteredCollectionParams) =>
    withQuery(`/library/${seg(itemId)}/filtered`, {
      type: p.parentType,
      filter: p.filterId,
      collectionType: p.collectionType,
      recursive: p.recursive,
      types: p.includeItemTypes?.length ? p.includeItemTypes.join(',') : undefined,
    }),
  /** ItemGrid: pass the ItemGridState as navigation state (see useNav().grid) */
  grid: () => '/grid',
  recordings: (itemId: string) => `/recordings/${seg(itemId)}`,
  liveTv: () => '/livetv',
  discover: () => '/discover',
  discoverItem: (mediaType: 'movie' | 'tv' | 'person' | string, tmdbId: string | number) =>
    `/discover/${seg(mediaType)}/${seg(String(tmdbId))}`,
  discoverMore: (type: string) => `/discover/more/${seg(type)}`,
  /** Release calendar (features/calendar, web only). `date` is a local day `YYYY-MM-DD`; both default to the remembered view and today. */
  calendar: (opts: { view?: 'agenda' | 'day' | 'week' | 'month'; date?: string } = {}) =>
    withQuery('/calendar', { view: opts.view, date: opts.date }),
  /** Request content (features/requests, web only): ask Seerr for films and shows. `q` = the search text, `kind` = films or shows only. */
  requests: (opts: { q?: string; kind?: 'movie' | 'tv' } = {}) => withQuery('/requests', { q: opts.q, kind: opts.kind }),
  /** web: approve another device's Quick Connect code (the drawer's Quick Connect item) */
  quickConnect: () => '/quick-connect',

  // full screen
  /**
   * Playback; t = start position in ms. `req` (web): the title's Seerr identity when Play was pressed in Request
   * content or Discover, so the player can offer "Request it" if the server no longer has the title.
   */
  play: (itemId: string, opts: { t?: number; transcode?: boolean; shuffle?: boolean; req?: { type: 'movie' | 'tv'; tmdbId: number } } = {}) =>
    withQuery(`/play/${seg(itemId)}`, {
      t: opts.t ? Math.round(opts.t) : undefined,
      transcode: opts.transcode,
      shuffle: opts.shuffle,
      req: opts.req ? `${opts.req.type}:${opts.req.tmdbId}` : undefined,
    }),
  /** PlaybackList (play/shuffle a series, season, box set, playlist, genre...) */
  playList: (
    itemId: string,
    opts: { index?: number; shuffle?: boolean; recursive?: boolean; sort?: string; order?: 'asc' | 'desc'; filter?: string } = {},
  ) =>
    withQuery(`/play/list/${seg(itemId)}`, {
      index: opts.index,
      shuffle: opts.shuffle,
      recursive: opts.recursive,
      sort: opts.sort,
      order: opts.order,
      filter: opts.filter,
    }),
  nowPlaying: () => '/now-playing',
  /** Slideshow (photos/SlideshowPage). `id` = the photo to open on (web), `sort`/`order` = the grid's sort. */
  slideshow: (
    parentId: string,
    opts: { index?: number; id?: string | null; start?: boolean; recursive?: boolean; filter?: string; sort?: string; order?: 'asc' | 'desc' } = {},
  ) =>
    withQuery(`/slideshow/${seg(parentId)}`, {
      index: opts.index,
      id: opts.id ?? undefined,
      start: opts.start,
      recursive: opts.recursive,
      sort: opts.sort,
      order: opts.order,
      filter: opts.filter,
    }),
  settings: (screen?: SettingsScreen) => (screen && screen !== 'basic' ? `/settings/${screen}` : '/settings'),
  subtitleSettings: (opts: { hdr?: boolean } = {}) => withQuery('/settings/subtitles', { hdr: opts.hdr }),
  /** one subject of Settings (web-only regrouping: src/features/settings/topics.ts) */
  settingsTopic: (topic: string) => `/settings/topic/${seg(topic)}`,
  license: () => '/license',
  debug: () => '/debug',

  /** Admin panel (src/features/admin). Ids are encoded; routes are declared in routes.tsx. */
  admin: {
    overview: () => '/admin',
    server: () => '/admin/server',
    /** Admin › Server › Request service: the Seerr key that lets people request content without signing in to Seerr. */
    requestService: () => '/admin/server/requests',
    users: () => '/admin/users',
    user: (userId: string) => `/admin/users/${seg(userId)}`,
    signupSettings: () => '/admin/users/signups',
    /** Admin › Users › Default settings: the defaults for everyone and the presets (src/features/admin/settingsDefaults). */
    settingsDefaults: () => '/admin/users/settings',
    /** Admin › Users › one person › Settings: that person's app settings and Jellyfin settings; `apply` opens a preset's dialog. */
    userSettings: (userId: string, opts: { apply?: string } = {}) => withQuery(`/admin/users/${seg(userId)}/settings`, { apply: opts.apply }),
    libraries: () => '/admin/libraries',
    libraryDefaults: () => '/admin/libraries/defaults',
    library: (itemId: string) => `/admin/libraries/${seg(itemId)}`,
    playback: () => '/admin/playback',
    transcoding: () => '/admin/playback/transcoding',
    devices: () => '/admin/devices',
    device: (deviceId: string) => `/admin/devices/${seg(deviceId)}`,
    activity: () => '/admin/activity',
    statistics: () => '/admin/statistics',
    plugins: () => '/admin/plugins',
    pluginCatalog: () => '/admin/plugins/catalog',
    pluginInstall: (packageGuid: string) => `/admin/plugins/catalog/${seg(packageGuid)}`,
    pluginRepositories: () => '/admin/plugins/repositories',
    plugin: (pluginId: string) => `/admin/plugins/${seg(pluginId)}`,
    pluginSettings: (pluginId: string) => `/admin/plugins/${seg(pluginId)}/settings`,
    tasks: () => '/admin/maintenance/tasks',
    task: (taskId: string) => `/admin/maintenance/tasks/${seg(taskId)}`,
    backups: () => '/admin/maintenance/backups',
    logs: () => '/admin/maintenance/logs',
    logViewer: (name: string) => `/admin/maintenance/logs/${seg(name)}`,
    network: () => '/admin/network',
    liveTv: () => '/admin/livetv',
  },

  // dev
  devGallery: () => '/dev/gallery',
  devLogin: (opts: { next?: string; server?: 'test' } = {}) => withQuery('/dev/login', { next: opts.next, server: opts.server }),
} as const

export type Nav = typeof nav

/**
 * `BaseItem.destination()` (W/data/model/BaseItem.kt, spec 02 §2.3): where a click on a card goes.
 */
export function itemDestination(
  item: Pick<
    BaseItemDto,
    'Id' | 'Type' | 'ExtraType' | 'SeasonId' | 'SeriesId' | 'ChannelId' | 'AlbumId' | 'CollectionType'
  >,
): string {
  const id = item.Id ?? ''
  if (item.ExtraType != null || item.Type === 'Trailer') return nav.play(id)
  switch (item.Type) {
    case 'Episode':
      return item.SeasonId && item.SeriesId ? nav.series(item.SeriesId, { season: item.SeasonId, episode: id }) : nav.item(id)
    case 'Season':
      return item.SeriesId ? nav.series(item.SeriesId, { season: id }) : nav.item(id)
    case 'TvChannel':
      return nav.play(id)
    case 'Program':
      return item.ChannelId ? nav.play(item.ChannelId) : nav.item(id)
    case 'Audio':
      return item.AlbumId ? nav.item(item.AlbumId, { song: id }) : nav.item(id)
    case 'CollectionFolder':
    case 'UserView':
    case 'Folder':
      return nav.library(id)
    default:
      return nav.item(id)
  }
}

// `admin` is a group of builders, not one builder: it is used as `nav.admin.user(id)` with `useNavigate()` or `go.to()`.
type Navigating<T> = {
  [K in keyof T]: T[K] extends (...args: infer A) => string ? (...args: A) => void : never
}

export type NavActions = Navigating<Omit<Nav, 'admin'>> & {
  /** navigate to a path built with nav.* */
  to: (path: string, options?: NavigateOptions) => void
  /** replace the current entry */
  replace: (path: string) => void
  /** browser Back (TV Back button) */
  back: () => void
  /** ItemGrid with its state */
  openGrid: (state: ItemGridState) => void
  /** card click */
  openItem: (item: Parameters<typeof itemDestination>[0]) => void
}

/** Navigation actions mirroring `nav`: `const go = useNav(); go.item(id)`. */
export function useNav(): NavActions {
  const navigate = useNavigate()
  return useMemo(() => {
    const bound = Object.fromEntries(
      Object.entries(nav)
        .filter(([, fn]) => typeof fn === 'function')
        .map(([k, fn]) => [
        k,
        (...args: unknown[]) => void navigate((fn as (...a: unknown[]) => string)(...args)),
      ]),
    ) as Navigating<Omit<Nav, 'admin'>>
    return {
      ...bound,
      to: (path: string, options?: NavigateOptions) => void navigate(path, options),
      replace: (path: string) => void navigate(path, { replace: true }),
      back: () => void navigate(-1),
      openGrid: (state: ItemGridState) => void navigate(nav.grid(), { state }),
      openItem: (item) => void navigate(itemDestination(item)),
    }
  }, [navigate])
}
