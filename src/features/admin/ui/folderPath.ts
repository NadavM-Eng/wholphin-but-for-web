// Pure path helpers of the folder picker: the parent of a path and the order of a folder listing.

/** One entry of the Environment API (`/Environment/DirectoryContents` and `/Environment/Drives`). */
export type FolderEntry = { Name?: string | null; Path?: string | null; Type?: string | null }

/** The folder above `path` (POSIX or Windows style), or null at a root. */
export function parentOf(path: string): string | null {
  const p = path.trim()
  if (p === '' || p === '/') return null
  if (/^[A-Za-z]:[\\/]?$/.test(p)) return null
  const sep = p.includes('\\') && !p.includes('/') ? '\\' : '/'
  const trimmed = p.replace(/[\\/]+$/, '')
  const i = trimmed.lastIndexOf(sep)
  if (i < 0) return null
  if (i === 0) return sep
  const head = trimmed.slice(0, i)
  return /^[A-Za-z]:$/.test(head) ? head + sep : head
}

/** Only the folders of a listing, with a usable path, sorted by name (case-insensitive). */
export function folderChoices(entries: readonly FolderEntry[]): { name: string; path: string }[] {
  return entries
    .filter((e) => e.Path && (e.Type == null || e.Type === 'Directory'))
    .map((e) => ({ name: e.Name || e.Path || '', path: e.Path as string }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}
