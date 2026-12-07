// The Plugins subject's pure logic: Jellyfin's four-part versions, which catalogue versions a server can run (targetAbi), whether an update is available, and one merged list of installed and catalogue plugins (built-ins get jellyfin-web's category fallback).
import type { PackageInfo, PluginInfo, VersionInfo } from '@jellyfin/sdk/lib/generated-client/models'
import { normaliseId } from '../overview/statsModel'

/** "10.11.11" or "14.0.0.0" → [10, 11, 11, 0]; parts that are not numbers count as 0. */
export function versionParts(v: string | null | undefined): [number, number, number, number] {
  const p = (v ?? '').split('.').map((x) => Number.parseInt(x, 10))
  return [0, 1, 2, 3].map((i) => (Number.isFinite(p[i]) ? (p[i] as number) : 0)) as [number, number, number, number]
}

/** Negative when a is older than b, 0 when equal, positive when newer. */
export function compareVersions(a: string | null | undefined, b: string | null | undefined): number {
  const x = versionParts(a)
  const y = versionParts(b)
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return (x[i] ?? 0) - (y[i] ?? 0)
  return 0
}

/** A version runs on the server when its target ABI is not newer than the server (no ABI: assumed to run). */
export const runsOn = (v: Pick<VersionInfo, 'targetAbi'>, serverVersion: string | null | undefined): boolean =>
  !v.targetAbi || !serverVersion || compareVersions(v.targetAbi, serverVersion) <= 0

/** The catalogue's versions newest first, each marked whether it runs on this server. */
export function versionsFor(pkg: PackageInfo | undefined, serverVersion: string | null | undefined): (VersionInfo & { compatible: boolean })[] {
  return [...(pkg?.versions ?? [])]
    .sort((a, b) => compareVersions(b.version, a.version))
    .map((v) => ({ ...v, compatible: runsOn(v, serverVersion) }))
}

/** The newest version this server can run, or null. */
export function newestCompatible(pkg: PackageInfo | undefined, serverVersion: string | null | undefined): VersionInfo | null {
  return versionsFor(pkg, serverVersion).find((v) => v.compatible) ?? null
}

/** jellyfin-web's fallback for built-ins the catalogue does not list (features/plugins/api/usePluginDetails). */
const BUILT_IN_CATEGORY: Record<string, string> = {
  a629c0dafac54c7e931a7174223f14c8: 'Music',
  '8c95c4d2e50c4fb0a4f36c06ff0f9a1a': 'Music',
  a628c0dafac54c7e9d1a7134223f14c8: 'MoviesAndShows',
  b8715ed16c4745289ad3f72deb539cd4: 'MoviesAndShows',
  '872a78491171458da6fb3de3d442ad30': 'General',
}

export interface PluginEntry {
  /** 32 hex digits. */
  id: string
  name: string
  description: string
  category: string | null
  owner: string | null
  installed: PluginInfo | null
  pkg: PackageInfo | null
  /** Installed and the catalogue has a newer version this server can run. */
  update: VersionInfo | null
  /** Built-in: cannot be uninstalled or disabled. */
  builtIn: boolean
}

/** Installed plugins and catalogue packages as one list by id, sorted by name. */
export function mergePlugins(installed: readonly PluginInfo[] | undefined, packages: readonly PackageInfo[] | undefined, serverVersion: string | null | undefined): PluginEntry[] {
  const byId = new Map<string, PluginEntry>()
  for (const pkg of packages ?? []) {
    const id = normaliseId(pkg.guid)
    if (!id) continue
    byId.set(id, { id, name: pkg.name ?? '', description: pkg.description || pkg.overview || '', category: pkg.category ?? null, owner: pkg.owner ?? null, installed: null, pkg, update: null, builtIn: false })
  }
  for (const p of installed ?? []) {
    const id = normaliseId(p.Id)
    if (!id) continue
    const had = byId.get(id)
    const newest = had?.pkg ? newestCompatible(had.pkg, serverVersion) : null
    byId.set(id, {
      id,
      name: p.Name || had?.name || '',
      description: p.Description || had?.description || '',
      category: had?.category ?? BUILT_IN_CATEGORY[id] ?? null,
      owner: had?.owner ?? (p.CanUninstall === false ? 'jellyfin' : null),
      installed: p,
      pkg: had?.pkg ?? null,
      update: newest && compareVersions(newest.version, p.Version) > 0 ? newest : null,
      builtIn: p.CanUninstall === false,
    })
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Repository hosts other than the official one ask before installing (as jellyfin-web does). */
export const OFFICIAL_REPOSITORY = /^https:\/\/repo\.jellyfin\.org\//
/** A package with no repository address counts as third party too (security review LOW-3). */
export const isThirdParty = (repositoryUrl: string | null | undefined) => !repositoryUrl || !OFFICIAL_REPOSITORY.test(repositoryUrl)
/** A repository fetched over plain http can be swapped by anyone on the way (security review LOW-4). */
export const isInsecure = (url: string | null | undefined) => !!url && /^http:\/\//i.test(url.trim())

/** What an installed plugin is doing (boards PL-Installed, PL-Settings-states). */
export type PluginState = 'active' | 'restart' | 'disabled' | 'failed' | 'notSupported' | 'superseded' | 'deleted' | 'available'

export function pluginState(e: PluginEntry): PluginState {
  const s = e.installed?.Status
  if (!e.installed) return 'available'
  if (s === 'Restart') return 'restart'
  if (s === 'Disabled') return 'disabled'
  if (s === 'Malfunctioned') return 'failed'
  if (s === 'NotSupported') return 'notSupported'
  if (s === 'Superceded' || s === 'Superseded') return 'superseded'
  if (s === 'Deleted') return 'deleted'
  return 'active'
}

/** "PR" for Playback Reporting, "T" for Trakt: the tile shown when a plugin has no picture. */
export function initials(name: string): string {
  const words = name.split(/[\s_-]+/).filter((w) => /[A-Za-z0-9]/.test(w))
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0]!.charAt(0).toUpperCase()
  return (words[0]!.charAt(0) + words[1]!.charAt(0)).toUpperCase()
}

/** "10.11" of "10.11.11". */
export function majorMinor(version: string | null | undefined): string {
  const [a, b] = versionParts(version)
  return `${a}.${b}`
}
