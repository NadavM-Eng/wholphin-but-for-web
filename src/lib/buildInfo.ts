// Which release is running: the build's short commit id and date (set at build time) shown in Settings > About and the Debug page.
import { ltr } from './bidi'

export interface AppBuild {
  /** Short commit id, "dev" under `npm run dev`, with "-dirty" when built from uncommitted files. */
  commit: string
  /** Build date as YYYY-MM-DD, empty under `npm run dev`. */
  date: string
}

/** "8 Dec 2026" in the interface language, or '' when the date is missing or not a date. */
export function formatBuildDate(date: string, language: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date)
  if (!m) return ''
  // Noon UTC rendered in UTC: the calendar day never shifts with the viewer's time zone.
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12))
  try {
    return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d)
  } catch {
    return date
  }
}

/** "8 Dec 2026 · 6ac7936" (the commit isolated left-to-right so it keeps its order inside Hebrew); just the commit when there is no date. */
export function formatBuild(build: AppBuild, language: string): string {
  const date = formatBuildDate(build.date, language)
  const commit = ltr(build.commit)
  return date ? `${date} · ${commit}` : commit
}

/** The build baked into this bundle. */
export const APP_BUILD: AppBuild = __APP_BUILD__
