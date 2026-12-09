// Nav drawer item model (W/ui/nav/NavDrawer.kt NavDrawerItem, W/services/NavDrawerService.kt). Pure.
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models'
import { normalizeId } from '../../lib/ids'
import { nav } from '../nav'

export type PinType = 'PINNED' | 'UNPINNED'

/** NavDrawerPinnedItem row (per user): type + user order (-1 = never ordered). */
export interface NavPin {
  type: PinType
  order: number
}

export type NavPins = Record<string, NavPin>

/** Font Awesome / drawable icon of a drawer item (NavDrawer.kt NavItem). */
export type DrawerIcon =
  | {
      kind: 'fa'
      name: 'heart' | 'ellipsis' | 'magnifying_glass_plus' | 'calendar_days' | 'square_plus' | 'film' | 'tv' | 'video' | 'music' | 'open_folder' | 'list_ul'
    }
  | { kind: 'drawable'; name: 'gf_dvr' }

export interface DrawerItem {
  /** `a_favorites`, `a_discover`, `a_calendar` and `a_requests` (web only), or `s_<uuid32>` for libraries */
  id: string
  kind: 'favorites' | 'discover' | 'calendar' | 'requests' | 'library'
  /** library display name (built-ins are translated by the drawer) */
  name: string | null
  /** library id (32-hex) */
  itemId: string | null
  collectionType: string | null
  isRecordingFolder: boolean
  icon: DrawerIcon
  /** app path the item navigates to */
  path: string
}

export interface DrawerState {
  items: DrawerItem[]
  moreItems: DrawerItem[]
}

export const FAVORITES_ID = 'a_favorites'
export const DISCOVER_ID = 'a_discover'
/** The release calendar (web only, Jellyfin Enhanced plugin). */
export const CALENDAR_ID = 'a_calendar'
/** Request content (web only): shown whenever the deployment has Seerr, linked or not (the page offers to connect). */
export const REQUESTS_ID = 'a_requests'
export const MORE_ID = 'a_more'
/** Selection key of the pinned Admin entry (web only; every /admin/* page selects it). */
export const ADMIN_ID = 'admin'
/** The Quick Connect entry beside Admin (web only, for everyone signed in when the server has Quick Connect on). */
export const QUICK_CONNECT_ID = 'quick_connect'

/** True for /admin and everything under it. */
export const isAdminPath = (path: string): boolean => /^\/admin(\/|$)/.test(path.split('?')[0])

/** `ServerNavDrawerItem.getId`: "s_" + UUID without dashes. */
export const libraryDrawerId = (itemId: string) => `s_${normalizeId(itemId)}`

/** `supportedCollectionTypes` (W/util/Constants.kt:25-38); null = mixed folders. */
const SUPPORTED = new Set<string | null>([
  'movies',
  'tvshows',
  'homevideos',
  'playlists',
  'boxsets',
  'livetv',
  'musicvideos',
  'folders',
  'music',
  'photos',
  null,
])

/** Library icons (NavDrawer.kt:664-692): film for anything not listed. */
export function libraryIcon(collectionType: string | null | undefined): DrawerIcon {
  switch (collectionType) {
    case 'movies':
      return { kind: 'fa', name: 'film' }
    case 'tvshows':
      return { kind: 'fa', name: 'tv' }
    case 'homevideos':
      return { kind: 'fa', name: 'video' }
    case 'livetv':
      return { kind: 'drawable', name: 'gf_dvr' }
    case 'music':
      return { kind: 'fa', name: 'music' }
    case 'boxsets':
      return { kind: 'fa', name: 'open_folder' }
    case 'playlists':
      return { kind: 'fa', name: 'list_ul' }
    default:
      return { kind: 'fa', name: 'film' }
  }
}

/**
 * Where a library entry goes: recording folder -> Recordings, Live TV collection -> the Live TV page,
 * anything else -> the collection page (upstream Destination.MediaItem dispatches on the collection type).
 */
export function libraryPath(itemId: string, collectionType: string | null, isRecordingFolder: boolean): string {
  if (isRecordingFolder) return nav.recordings(itemId)
  if (collectionType === 'livetv') return nav.liveTv()
  return nav.library(itemId)
}

/** `getAllUserLibraries` filter + map: supported collection types or recording folders, server order. */
export function librariesFromViews(views: readonly BaseItemDto[], recordingFolderIds: ReadonlySet<string>): DrawerItem[] {
  const out: DrawerItem[] = []
  for (const v of views) {
    if (!v.Id) continue
    const id = normalizeId(v.Id)
    const ct = (v.CollectionType as string | null | undefined) ?? null
    const isRec = recordingFolderIds.has(id)
    if (!SUPPORTED.has(ct) && !isRec) continue
    out.push({
      id: libraryDrawerId(id),
      kind: 'library',
      name: v.Name ?? '',
      itemId: id,
      collectionType: ct,
      isRecordingFolder: isRec,
      icon: libraryIcon(ct),
      path: libraryPath(v.Id, ct, isRec),
    })
  }
  return out
}

/**
 * Favorites, Discover when Seerr is active, the release calendar (web only) when the plugin offers it, then Request
 * content (web only) when the deployment has Seerr at all.
 */
export function builtinItems(discoverActive: boolean, calendarActive = false, requestsAvailable = false): DrawerItem[] {
  const fav: DrawerItem = {
    id: FAVORITES_ID,
    kind: 'favorites',
    name: null,
    itemId: null,
    collectionType: null,
    isRecordingFolder: false,
    icon: { kind: 'fa', name: 'heart' },
    path: nav.favorites(),
  }
  const disc: DrawerItem = {
    id: DISCOVER_ID,
    kind: 'discover',
    name: null,
    itemId: null,
    collectionType: null,
    isRecordingFolder: false,
    icon: { kind: 'fa', name: 'magnifying_glass_plus' },
    path: nav.discover(),
  }
  const cal: DrawerItem = {
    id: CALENDAR_ID,
    kind: 'calendar',
    name: null,
    itemId: null,
    collectionType: null,
    isRecordingFolder: false,
    icon: { kind: 'fa', name: 'calendar_days' },
    path: nav.calendar(),
  }
  const req: DrawerItem = {
    id: REQUESTS_ID,
    kind: 'requests',
    name: null,
    itemId: null,
    collectionType: null,
    isRecordingFolder: false,
    icon: { kind: 'fa', name: 'square_plus' },
    path: nav.requests(),
  }
  // Request content comes first, so the drawer shows it right below Search (NavDrawer) for everyone who never
  // reordered their drawer; saved orders keep their own positions (buildDrawerState sorts by the saved order first)
  return [...(requestsAvailable ? [req] : []), fav, ...(discoverActive ? [disc] : []), ...(calendarActive ? [cal] : [])]
}

/**
 * `updateNavDrawer`: stable sort by the saved order (unknown / -1 = end), then pinned (or unknown) items
 * go to the main list, the rest under "More". Pins for items the server no longer returns are ignored.
 */
export function buildDrawerState(all: readonly DrawerItem[], pins: NavPins): DrawerState {
  const key = (it: DrawerItem) => {
    const o = pins[it.id]?.order
    return o != null && o >= 0 ? o : Number.MAX_SAFE_INTEGER
  }
  const sorted = all
    .map((it, i) => ({ it, i }))
    .sort((a, b) => key(a.it) - key(b.it) || a.i - b.i)
    .map((x) => x.it)
  const items: DrawerItem[] = []
  const moreItems: DrawerItem[] = []
  for (const it of sorted) {
    if ((pins[it.id]?.type ?? 'PINNED') === 'PINNED') items.push(it)
    else moreItems.push(it)
  }
  return { items, moreItems }
}

// ---- Selection (NavDrawerViewModel.updateSelectedIndex) -------------------------------------

/** Selection key: a built-in page or a drawer item id. */
export type DrawerSelection = 'home' | 'search' | 'nowPlaying' | string

/**
 * Which drawer entry a single app path corresponds to, or null (e.g. a detail page).
 * Upstream compares destinations structurally, so only the exact drawer destinations match.
 */
export function selectionForPath(path: string, state: DrawerState): DrawerSelection | null {
  const p = path.split('?')[0].replace(/\/+$/, '') || '/'
  if (p === '/') return 'home'
  if (p === '/search') return 'search'
  if (p === '/now-playing') return 'nowPlaying'
  if (isAdminPath(p)) return ADMIN_ID
  if (p === '/quick-connect') return QUICK_CONNECT_ID
  const all = [...state.items, ...state.moreItems]
  for (const it of all) {
    const target = it.path.split('?')[0]
    if (target === p) return it.id
    if (it.kind === 'library' && it.itemId) {
      // ids in URLs may be dashed or upper-case. Either prefix matches the entry: a card click reaches the Live TV
      // library and recording folders at /library/<id> (itemDestination), the drawer at /livetv or /recordings/<id>.
      const m = /^\/(library|recordings)\/([^/]+)$/.exec(p)
      if (m && normalizeId(decodeURIComponent(m[2])) === it.itemId) return it.id
    }
  }
  return null
}

/**
 * True for a page the drawer itself leads to (Home, Search, Favorites, Discover, a library): the shell shows no
 * Back button there, the drawer is the way out (owner request; web-only, the TV has no on-screen Back). Until the
 * libraries have loaded the drawer is empty, so the path's shape decides and the button does not flash.
 */
const ADMIN_DESTINATIONS = new Set([
  nav.admin.overview(),
  nav.admin.server(),
  nav.admin.users(),
  nav.admin.libraries(),
  nav.admin.playback(),
  nav.admin.devices(),
  nav.admin.activity(),
  nav.admin.statistics(),
  nav.admin.plugins(),
  // the other tabs of a subject are destinations too (as Activity is)
  nav.admin.pluginCatalog(),
  nav.admin.pluginRepositories(),
  nav.admin.tasks(),
  nav.admin.backups(),
  nav.admin.logs(),
  nav.admin.network(),
  nav.admin.liveTv(),
])

export function isDrawerDestination(path: string, state: DrawerState): boolean {
  // The Overview and each subject's own page are destinations of the admin side menu; the pages below them have their breadcrumb and Back.
  if (isAdminPath(path)) return ADMIN_DESTINATIONS.has(path.split('?')[0].replace(/\/+$/, '') || '/')
  if (selectionForPath(path, state) != null) return true
  // the calendar is a drawer page even while its entry is hidden (an old link on a server without the add-on)
  if ((path.split('?')[0].replace(/\/+$/, '') || '/') === nav.calendar()) return true
  if (state.items.length + state.moreItems.length > 0) return false
  const p = path.split('?')[0].replace(/\/+$/, '') || '/'
  return p === nav.favorites() || p === nav.discover() || p === nav.calendar() || p === nav.requests() || /^\/(livetv|(library|recordings)\/[^/]+)$/.test(p)
}

/** Walks the stack from the top down; first match wins. */
export function selectionForStack(paths: readonly string[], state: DrawerState): DrawerSelection | null {
  for (let i = paths.length - 1; i >= 0; i--) {
    const s = selectionForPath(paths[i], state)
    if (s != null) return s
  }
  return null
}
