// The device list's pure logic: rows from the server's devices and sessions (active now, this browser), search and filters, and which devices a clean-up would remove, grouped by person.
import type { DeviceInfoDto, SessionInfoDto } from '@jellyfin/sdk/lib/generated-client/models'
import { normaliseId } from '../overview/statsModel'

/** Devices unused this long are marked (a gold date) and counted on the last tile. */
export const STALE_DAYS = 90
export const CLEANUP_DAYS = [30, 60, 90, 180, 365] as const
const DAY = 86_400_000

export interface DeviceRow {
  id: string
  name: string
  app: string
  version: string | null
  userId: string | null
  userName: string | null
  /** UTC ms, 0 when unknown. */
  lastUsed: number
  active: boolean
  /** This browser: never removed from here. */
  own: boolean
}

export function toDeviceRows(devices: readonly DeviceInfoDto[], sessions: readonly SessionInfoDto[] | undefined, ownId: string): DeviceRow[] {
  const active = new Set((sessions ?? []).filter((s) => s.IsActive !== false && s.DeviceId).map((s) => s.DeviceId))
  return devices
    .filter((d) => d.Id)
    .map((d) => ({
      id: d.Id ?? '',
      name: d.CustomName?.trim() || d.Name || '',
      app: d.AppName ?? '',
      version: d.AppVersion ?? null,
      userId: normaliseId(d.LastUserId),
      userName: d.LastUserName ?? null,
      lastUsed: Date.parse(d.DateLastActivity ?? '') || 0,
      active: active.has(d.Id),
      own: d.Id === ownId,
    }))
    // devices in use come first in a fixed order (their last use changes with every progress report), then by last use
    .sort((a, b) => Number(b.active) - Number(a.active) || (a.active ? a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1) : b.lastUsed - a.lastUsed))
}

export function filterDevices(rows: readonly DeviceRow[], query: string, userId: string | null, app: string | null): DeviceRow[] {
  const q = query.trim().toLocaleLowerCase()
  return rows.filter(
    (r) =>
      (!userId || r.userId === userId) &&
      (!app || r.app === app) &&
      (!q || r.name.toLocaleLowerCase().includes(q) || r.app.toLocaleLowerCase().includes(q) || (r.userName ?? '').toLocaleLowerCase().includes(q)),
  )
}

export const isStale = (r: DeviceRow, now: number) => r.lastUsed > 0 && now - r.lastUsed > STALE_DAYS * DAY

/** Days a device counts as recently used (the "Used in the last 30 days" tile). */
export const RECENT_DAYS = 30
export const isRecent = (r: DeviceRow, now: number) => r.lastUsed > 0 && now - r.lastUsed <= RECENT_DAYS * DAY

/** The tile filters of the Devices page (`?show=`), as on Users. */
export const DEVICE_SHOWS = ['all', 'active', 'recent', 'stale'] as const
export type DeviceShow = (typeof DEVICE_SHOWS)[number]

export const readDeviceShow = (v: string | null): DeviceShow => ((DEVICE_SHOWS as readonly string[]).includes(v ?? '') ? (v as DeviceShow) : 'all')

/** The rows a tile filter keeps. */
export function byShow(rows: readonly DeviceRow[], show: DeviceShow, now: number): DeviceRow[] {
  if (show === 'active') return rows.filter((r) => r.active)
  if (show === 'recent') return rows.filter((r) => isRecent(r, now))
  if (show === 'stale') return rows.filter((r) => isStale(r, now))
  return [...rows]
}

/**
 * Devices not used for `days` days, never this browser nor one in use now. The server lists one row per sign-in and
 * removes by device id, which signs out every row of that id; so an id goes only when all its rows qualify (an old
 * sign-in of a browser someone else used yesterday stays).
 */
export function cleanupCandidates(rows: readonly DeviceRow[], days: number, now: number): DeviceRow[] {
  const old = (r: DeviceRow) => !r.own && !r.active && now - r.lastUsed > days * DAY
  const kept = new Set(rows.filter((r) => !old(r)).map((r) => r.id))
  return rows.filter((r) => old(r) && !kept.has(r.id))
}

export interface PersonDevices {
  userId: string | null
  userName: string | null
  devices: DeviceRow[]
  /** Newest last use among them. */
  last: number
}

/** Candidates by person, the person with the newest device first. */
export function byPerson(rows: readonly DeviceRow[]): PersonDevices[] {
  const map = new Map<string, PersonDevices>()
  for (const r of rows) {
    const k = r.userId ?? ''
    const g = map.get(k) ?? { userId: r.userId, userName: r.userName, devices: [], last: 0 }
    g.devices.push(r)
    g.last = Math.max(g.last, r.lastUsed)
    map.set(k, g)
  }
  return [...map.values()].sort((a, b) => b.last - a.last)
}

/**
 * Everyone signed in on device `id`, in list order, each once. The server lists one row per sign-in and a removal
 * signs out every one of them, so the confirmation names them all.
 */
export function peopleOnDevice(rows: readonly Pick<DeviceRow, 'id' | 'userName'>[], id: string): string[] {
  const names: string[] = []
  for (const r of rows) if (r.id === id && r.userName && !names.includes(r.userName)) names.push(r.userName)
  return names
}
