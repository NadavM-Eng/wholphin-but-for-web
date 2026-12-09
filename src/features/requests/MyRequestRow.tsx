// A row of "Your requests": the title (its details load per row), "Film · 2024" or "Show · Season 2", the date asked, the request's status, and Cancel request or Play.
import { useTranslate } from '../common/useTranslate'
import {
  fromMovie,
  fromTv,
  jellyfinIdOf,
  RequestStatus,
  useSeerrImageContext,
  yearOfDate,
  type MediaRequest,
  type MovieDetails,
  type TvDetails,
} from '../../api/seerr'
import { discoveredItemHref, itemDestinationHref } from '../discover/links'
import { useTitleDetails } from './requestQueries'
import { requestRowState, requestSeasonNumbers } from './requestStatus'
import { filmLine, formatRequestDate, requestedSeasonsLine } from './requestText'
import { useRequestsUi } from './requestsUi'
import { RowButton } from './RowButton'
import { StatusLine } from './StatusLine'
import { TitleRow } from './TitleRow'
import { titleKey } from './useRequestFlow'

export function MyRequestRow({ request, type, id }: { request: MediaRequest; type: 'movie' | 'tv'; id: number }) {
  const { t } = useTranslate()
  const ui = useRequestsUi()
  const ctx = useSeerrImageContext()
  const details = useTitleDetails(type, id)
  const data = details.data
  const item = data ? (type === 'movie' ? fromMovie(ctx, data as MovieDetails) : fromTv(ctx, data as TvDetails)) : null
  const jellyfinId = jellyfinIdOf(request.media) ?? item?.jellyfinItemId ?? null
  const key = titleKey(type, id)
  // the title's own details, once loaded, know best whether it is still in the library (also found again under a new id)
  const info = data?.mediaInfo
  const seen = info ? { ...request, media: { ...request.media, status: info.status, status4k: info.status4k } } : request
  // a newer request for the same title (anyone's) that is waiting or approved: no second one
  const open = (r: MediaRequest) => r.id !== request.id && (r.status === RequestStatus.PENDING || r.status === RequestStatus.APPROVED)
  const askedAgain =
    ui.myRequests.some((r) => r.type === type && r.media?.tmdbId === id && open(r)) || (info?.requests ?? []).some(open)
  const base = requestRowState(seen, ui.userId, jellyfinId != null, askedAgain)
  const o = ui.flow.overrides.get(key)
  // a cancelled request leaves the list when Seerr is read again; until then it says nothing and offers nothing
  const row = o?.kind === 'cancelled' ? { ...base, status: 'none' as const, action: null } : base
  const title = item?.title ?? ''
  const ref = { type, id, title }

  return (
    <TitleRow
      variant="request"
      rowKey={key}
      posterUrl={item?.posterUrl ?? null}
      title={title || ' '}
      href={item ? itemDestinationHref(item) : discoveredItemHref({ type, id, title: null })}
      sub={type === 'movie' ? filmLine(t, yearOfDate(item?.releaseDate)) : requestedSeasonsLine(t, requestSeasonNumbers(request))}
      date={formatRequestDate(request.createdAt, ui.locale)}
      status={row.status !== 'none' && <StatusLine status={row.status} />}
      action={
        <RowButton
          action={row.action}
          busy={ui.flow.busy.has(key)}
          onRequest={(is4k) => void ui.flow.requestFilm(ref, is4k)}
          onSeasons={() =>
            ui.openSeasons({ id, title, posterUrl: item?.posterUrl ?? null, year: yearOfDate(item?.releaseDate) })
          }
          onCancel={() => row.cancelId != null && void ui.flow.cancel(ref, row.cancelId)}
          onPlay={() => jellyfinId && ui.play(type, jellyfinId, id)}
        />
      }
    />
  )
}
