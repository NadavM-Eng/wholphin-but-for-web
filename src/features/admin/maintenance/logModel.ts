// Reading a Jellyfin log file for the viewer: entries ("[2026-12-05 10:14:09.123 +00:00] [WRN] [12] Source: text") with their continuation lines, the level counts, a search, and which transcode log is which.

export type LogLevel = 'VRB' | 'DBG' | 'INF' | 'WRN' | 'ERR' | 'FTL'

export interface LogEntry {
  /** 0-based position among the entries. */
  index: number
  /** "10:14:09", or empty when the line had no time. */
  time: string
  level: LogLevel | null
  /** The first line after the prefix, then any continuation lines. */
  text: string
}

const HEAD = /^\[(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})(?:\.\d+)?[^\]]*\]\s*\[([A-Z]{3})\]\s*(?:\[\d+\]\s*)?(.*)$/

export function parseLog(text: string): LogEntry[] {
  const out: LogEntry[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = HEAD.exec(line)
    if (m) out.push({ index: out.length, time: m[2]!, level: m[3] as LogLevel, text: m[4]! })
    else if (out.length > 0 && line !== '') out[out.length - 1]!.text += `\n${line}`
    else if (line !== '') out.push({ index: out.length, time: '', level: null, text: line })
  }
  return out
}

/** The chips: Information, Warning and Error (fatal counts as error, verbose and debug as information). */
export type LevelGroup = 'info' | 'warn' | 'error'

export function levelGroup(level: LogLevel | null): LevelGroup {
  return level === 'WRN' ? 'warn' : level === 'ERR' || level === 'FTL' ? 'error' : 'info'
}

export function levelCounts(entries: readonly LogEntry[]): Record<LevelGroup, number> {
  const c = { info: 0, warn: 0, error: 0 }
  for (const e of entries) c[levelGroup(e.level)]++
  return c
}

/** Entries of the chosen groups that contain the search (letter case ignored). */
export function filterLog(entries: readonly LogEntry[], groups: ReadonlySet<LevelGroup>, query: string): LogEntry[] {
  const q = query.trim().toLowerCase()
  return entries.filter((e) => groups.has(levelGroup(e.level)) && (!q || e.text.toLowerCase().includes(q)))
}

/** A transcode log's kind and start, from its name ("FFmpeg.Transcode-2026-12-05_19-58-11_a41c.log"). */
export function transcodeLogInfo(name: string): { kind: string; at: number | null } | null {
  const m = /^FFmpeg\.([A-Za-z]+)-(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})/.exec(name)
  if (!m) return /^FFmpeg\./.test(name) ? { kind: name.split(/[.-]/)[1] ?? '', at: null } : null
  const [, kind, y, mo, d, h, mi, s] = m
  return { kind: kind!, at: new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s)).getTime() }
}
