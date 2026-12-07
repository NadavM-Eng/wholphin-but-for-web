// The Overview's "needs attention" list: pending restart, failed task runs, full disks, plugins that need a restart or are broken, a server update.
import type { PluginInfo, SystemInfo, SystemStorageDto, TaskInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { useMemo } from 'react'
import { useAdminLiveStore } from './liveStore'
import { usePlugins, useScheduledTasks, useStorage, useSystemInfo } from './queries'

export type AttentionKind = 'restart' | 'taskFailed' | 'diskFull' | 'pluginRestart' | 'pluginBroken' | 'updateAvailable'

export interface AttentionItem {
  /** Stable id, e.g. `task:<id>`. */
  id: string
  kind: AttentionKind
  severity: 'warn' | 'err'
  /** i18n key (in `en/api.json`) and its `{{p1}}` values, so the list can be shown with `t(textKey, values)`. */
  textKey: string
  values: Record<string, string | number>
  /** Where the item points. Overview maps it to a route. */
  target: { area: 'server' | 'tasks' | 'plugins'; id?: string }
}

export interface AttentionInput {
  systemInfo?: SystemInfo | null
  storage?: SystemStorageDto | null
  tasks?: readonly TaskInfo[] | null
  plugins?: readonly PluginInfo[] | null
  /** A `RestartRequired` socket message arrived. */
  restartRequiredMessage?: boolean
}

/** A disk is flagged from this share of used space; it is an error from `DISK_ERROR_PERCENT`. */
export const DISK_WARN_PERCENT = 90
export const DISK_ERROR_PERCENT = 95

export interface DiskUsage {
  /** Every library with a folder on the disk, comma separated (with the path when one library spans two disks), else the folder path. */
  label: string
  /** The libraries with a folder on this disk, in the server's order. */
  libraries: string[]
  /** The first folder seen on the disk: unique per disk, used for ids and keys. */
  path: string
  usedPercent: number
  freeBytes: number
  totalBytes: number
}

/**
 * One entry per disk. Folders that share the server's `DeviceId` are one disk (even when their byte counts differ a
 * little between two reads); folders whose free and used bytes agree (within a small tolerance, as they are read a moment apart) are also one disk, because container
 * mounts give every folder its own device id (probe: 15 folders, 15 ids on one host). Every library with a folder on a
 * disk is named on it (owner 2026-12-05: a disk holding several libraries showed only the first one).
 */
export function diskUsages(storage: SystemStorageDto | null | undefined): DiskUsage[] {
  if (!storage) return []
  const libraryOf = new Map<string, string[]>()
  for (const lib of storage.Libraries ?? []) {
    for (const f of lib.Folders ?? []) if (f.Path && lib.Name) libraryOf.set(f.Path, [...(libraryOf.get(f.Path) ?? []), lib.Name])
  }
  // Library folders first, so a disk is named after its libraries.
  const folders = [
    ...(storage.Libraries ?? []).flatMap((l) => l.Folders ?? []),
    storage.ProgramDataFolder,
    storage.WebFolder,
    storage.ImageCacheFolder,
    storage.CacheFolder,
    storage.LogFolder,
    storage.InternalMetadataFolder,
    storage.TranscodingTempFolder,
  ]
  const disks: (DiskUsage & { devices: Set<string>; free: number; used: number })[] = []
  for (const f of folders) {
    if (!f?.Path) continue
    const free = f.FreeSpace ?? 0
    const used = f.UsedSpace ?? 0
    const total = free + used
    if (total <= 0) continue
    // The folders are read a moment apart, so one disk's counts can differ a little: within 0.001 % of its size is the same disk.
    const tolerance = total * 1e-5
    let disk = disks.find((d) => (f.DeviceId && d.devices.has(f.DeviceId)) || (Math.abs(d.free - free) <= tolerance && Math.abs(d.used - used) <= tolerance))
    if (!disk) {
      disk = { label: '', libraries: [], path: f.Path, usedPercent: (used / total) * 100, freeBytes: free, totalBytes: total, devices: new Set(), free, used }
      disks.push(disk)
    }
    if (f.DeviceId) disk.devices.add(f.DeviceId)
    for (const name of libraryOf.get(f.Path) ?? []) if (!disk.libraries.includes(name)) disk.libraries.push(name)
  }
  // A library on two disks: tell its entries apart by their path.
  const count = new Map<string, number>()
  for (const d of disks) for (const n of d.libraries) count.set(n, (count.get(n) ?? 0) + 1)
  return disks.map(({ libraries, path, usedPercent, freeBytes, totalBytes }) => {
    const names = libraries.map((n) => ((count.get(n) ?? 0) > 1 ? `${n} (${path})` : n))
    return { label: names.length ? names.join(', ') : path, libraries, path, usedPercent, freeBytes, totalBytes }
  })
}

/** Libraries whose folders all come back without a size (a network share the server cannot measure): shown apart, so none is missing. */
export function unmeasuredLibraries(storage: SystemStorageDto | null | undefined): { name: string; path: string }[] {
  return (storage?.Libraries ?? [])
    .filter((l) => l.Name && (l.Folders ?? []).length > 0 && (l.Folders ?? []).every((f) => (f.FreeSpace ?? 0) + (f.UsedSpace ?? 0) <= 0))
    .map((l) => ({ name: l.Name!, path: l.Folders![0]!.Path ?? '' }))
}

/** The list, from what the queries returned. Pure, so it is unit-tested without a server. */
export function buildAttention(input: AttentionInput): AttentionItem[] {
  const items: AttentionItem[] = []
  const plugins = input.plugins ?? []

  const restartPlugins = plugins.filter((p) => p.Status === 'Restart')
  if (input.systemInfo?.HasPendingRestart || input.restartRequiredMessage || restartPlugins.length > 0) {
    items.push({
      id: 'restart',
      kind: 'restart',
      severity: 'warn',
      textKey: 'web_admin_api_attention_restart',
      values: {},
      target: { area: 'server' },
    })
  }

  for (const t of input.tasks ?? []) {
    if (t.LastExecutionResult?.Status === 'Failed' && t.Id) {
      items.push({
        id: `task:${t.Id}`,
        kind: 'taskFailed',
        severity: 'err',
        textKey: 'web_admin_api_attention_task_failed',
        values: { p1: t.Name ?? t.Key ?? t.Id },
        target: { area: 'tasks', id: t.Id },
      })
    }
  }

  for (const d of diskUsages(input.storage)) {
    if (d.usedPercent >= DISK_WARN_PERCENT) {
      items.push({
        id: `disk:${d.path}`,
        kind: 'diskFull',
        severity: d.usedPercent >= DISK_ERROR_PERCENT ? 'err' : 'warn',
        textKey: 'web_admin_api_attention_disk_full',
        values: { p1: d.label, p2: Math.floor(d.usedPercent) },
        target: { area: 'server' },
      })
    }
  }

  for (const p of plugins) {
    const name = p.Name ?? p.Id ?? ''
    if (p.Status === 'Restart') {
      items.push({
        id: `plugin-restart:${p.Id}`,
        kind: 'pluginRestart',
        severity: 'warn',
        textKey: 'web_admin_api_attention_plugin_restart',
        values: { p1: name },
        target: { area: 'plugins', id: p.Id },
      })
    } else if (p.Status === 'Malfunctioned' || p.Status === 'NotSupported') {
      items.push({
        id: `plugin-broken:${p.Id}`,
        kind: 'pluginBroken',
        severity: 'err',
        textKey: 'web_admin_api_attention_plugin_broken',
        values: { p1: name },
        target: { area: 'plugins', id: p.Id },
      })
    }
  }

  // `HasUpdateAvailable` is deprecated and carries no version number; it may be absent on newer servers.
  if (input.systemInfo?.HasUpdateAvailable) {
    items.push({
      id: 'update',
      kind: 'updateAvailable',
      severity: 'warn',
      textKey: 'web_admin_api_attention_update',
      values: {},
      target: { area: 'server' },
    })
  }
  return items
}

/** The list for the Overview. Sources that fail to load (for example a 403 on plugins) simply add nothing. */
export function useAttention(): { items: AttentionItem[]; isPending: boolean } {
  const info = useSystemInfo()
  const storage = useStorage()
  const tasks = useScheduledTasks()
  const plugins = usePlugins()
  const restartRequiredMessage = useAdminLiveStore((s) => s.restartRequired)
  const items = useMemo(
    () =>
      buildAttention({
        systemInfo: info.data,
        storage: storage.data,
        tasks: tasks.data,
        plugins: plugins.data,
        restartRequiredMessage,
      }),
    [info.data, storage.data, tasks.data, plugins.data, restartRequiredMessage],
  )
  return { items, isPending: info.isPending || storage.isPending || tasks.isPending || plugins.isPending }
}
