// Pure helpers of the Server page: the server's disks with what each holds, a masked API key, and the "Auto" numbers.
import type { FolderStorageDto, SystemStorageDto } from '@jellyfin/sdk/lib/generated-client/models'

export type FolderRole = 'programData' | 'web' | 'imageCache' | 'cache' | 'logs' | 'metadata' | 'transcodes'

export interface ServerDisk {
  key: string
  usedBytes: number
  totalBytes: number
  percent: number
  /** What lives on it: system folder roles (translated by the page) and library names, in that order. */
  roles: FolderRole[]
  libraries: string[]
}

const ROLES: readonly [FolderRole, keyof SystemStorageDto][] = [
  ['programData', 'ProgramDataFolder'],
  ['web', 'WebFolder'],
  ['imageCache', 'ImageCacheFolder'],
  ['cache', 'CacheFolder'],
  ['logs', 'LogFolder'],
  ['metadata', 'InternalMetadataFolder'],
  ['transcodes', 'TranscodingTempFolder'],
]

/**
 * One entry per disk, fullest first. Folders that share a `DeviceId`, or whose free and used bytes agree (read a moment
 * apart, so within 0.001 % of the size), are one disk; container mounts give every folder its own id.
 */
export function serverDisks(storage: SystemStorageDto | null | undefined): ServerDisk[] {
  if (!storage) return []
  const disks: (ServerDisk & { devices: Set<string>; free: number; used: number })[] = []
  const place = (f: FolderStorageDto | null | undefined, add: (d: ServerDisk) => void) => {
    if (!f?.Path) return
    const free = f.FreeSpace ?? 0
    const used = f.UsedSpace ?? 0
    const total = free + used
    if (total <= 0) return
    const tol = total * 1e-5
    let disk = disks.find((d) => (f.DeviceId && d.devices.has(f.DeviceId)) || (Math.abs(d.free - free) <= tol && Math.abs(d.used - used) <= tol))
    if (!disk) {
      disk = { key: f.Path, usedBytes: used, totalBytes: total, percent: (used / total) * 100, roles: [], libraries: [], devices: new Set(), free, used }
      disks.push(disk)
    }
    if (f.DeviceId) disk.devices.add(f.DeviceId)
    add(disk)
  }
  for (const [role, field] of ROLES) {
    place(storage[field] as FolderStorageDto | undefined, (d) => {
      if (!d.roles.includes(role)) d.roles.push(role)
    })
  }
  for (const lib of storage.Libraries ?? []) {
    for (const f of lib.Folders ?? []) {
      place(f, (d) => {
        if (lib.Name && !d.libraries.includes(lib.Name)) d.libraries.push(lib.Name)
      })
    }
  }
  return disks
    .map(({ key, usedBytes, totalBytes, percent, roles, libraries }) => ({ key, usedBytes, totalBytes, percent, roles, libraries }))
    .sort((a, b) => b.percent - a.percent)
}

/** "a1b2…9f0e": enough to tell keys apart, never the whole key. */
export function maskKey(key: string | null | undefined): string {
  if (!key) return ''
  return key.length <= 8 ? '…' : `${key.slice(0, 4)}…${key.slice(-4)}`
}

/** CSS rules in a style sheet, roughly (closing braces at the top level). */
export function countCssRules(css: string | null | undefined): number {
  if (!css) return 0
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '')
  let depth = 0
  let rules = 0
  for (const ch of text) {
    if (ch === '{') depth++
    else if (ch === '}') {
      depth = Math.max(0, depth - 1)
      if (depth === 0) rules++
    }
  }
  return rules
}
