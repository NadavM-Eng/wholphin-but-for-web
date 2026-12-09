import clsx from 'clsx'
import { Fragment, type ReactNode } from 'react'
import { CommunityRating } from './CommunityRating'
import { CriticRating } from './CriticRating'
import styles from './QuickDetails.module.css'

export type QuickDetailsProps = {
  /** The basic parts in order (year, "S2 E5", runtime, "45m left"…), already formatted. */
  parts: (string | null | undefined)[]
  officialRating?: string | null
  communityRating?: number | null
  criticRating?: number | null
  /** Already formatted, e.g. "Ends at 10:42 PM". */
  endsAt?: string | null
  locale?: string
  className?: string
}

/** Upstream dot separator `"  •  "` (`Formatting.kt` `dot()`). */
export const DOT = '  •  '

/**
 * One part as its own direction isolate, so the dots keep the parts in the page's order: unisolated, a Hebrew line
 * drew "2006 • 5 items • G" as "items • G 5 • 2006". A part with letters takes its own direction ("5 פריטים",
 * "PG-13"); one without (a year, "2010–2015", a time) is left to right, so its dash and colon never turn around.
 */
function isolated(text: string): ReactNode {
  return /\p{L}/u.test(text) ? <bdi>{text}</bdi> : <bdi dir="ltr">{text}</bdi>
}

/**
 * Upstream `QuickDetails`: titleSmall, onSurface, one line (as tall as the font, 16.4dp); basic parts joined
 * by the dot, then official rating, community rating (star), critic rating (tomato) and "ends at", each after
 * a dot. The rating icons are inline 1em boxes directly after their number.
 */
export function QuickDetails({ parts, officialRating, communityRating, criticRating, endsAt, locale, className }: QuickDetailsProps) {
  const segments: ReactNode[] = parts.filter((p): p is string => !!p).map(isolated)
  if (officialRating) segments.push(isolated(officialRating))
  if (communityRating != null) segments.push(<CommunityRating value={communityRating} locale={locale} inline />)
  if (criticRating != null) segments.push(<CriticRating value={criticRating} inline />)
  if (endsAt) segments.push(isolated(endsAt))
  if (segments.length === 0) return null
  return (
    <p className={clsx(styles.line, className)}>
      {segments.map((s, i) => (
        <Fragment key={i}>
          {i > 0 && <span className={styles.dot}>{DOT}</span>}
          {s}
        </Fragment>
      ))}
    </p>
  )
}
