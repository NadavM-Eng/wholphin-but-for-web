// A search result on the Request content page: a film or a show with its status from Seerr (and the person's own requests), "Film · 2025" or "Show · 2026 · 4 seasons", and its one button.
import { useMemo } from 'react'
import { useTranslate } from '../common/useTranslate'
import { availabilityFrom, yearOfDate, type MediaRequest, type TvDetails } from '../../api/seerr'
import { itemDestinationHref } from '../discover/links'
import { useTitleDetails, type FoundTitle } from './requestQueries'
import { filmRowState, seasonCount, seasonRows, showRowState } from './requestStatus'
import { filmLine, showLine, statusSubLine } from './requestText'
import { useRequestsUi } from './requestsUi'
import { RowButton } from './RowButton'
import { StatusLine } from './StatusLine'
import { TitleRow } from './TitleRow'
import { applyOverride } from './rowOverride'
import { titleKey } from './useRequestFlow'

/** Requests known for one title: Seerr's own list on its details (everyone's), then the person's own. */
function requestsFor(type: 'movie' | 'tv', id: number, tv: TvDetails | undefined, mine: readonly MediaRequest[]): MediaRequest[] {
  const list = [...(tv?.mediaInfo?.requests ?? [])]
  for (const r of mine) if (r.type === type && r.media?.tmdbId === id && !list.some((x) => x.id === r.id)) list.push(r)
  return list
}

export function FoundRow({ item }: { item: FoundTitle }) {
  const { t } = useTranslate()
  const ui = useRequestsUi()
  const isTv = item.type === 'tv'
  // a show's season count and season statuses come with its details
  const details = useTitleDetails('tv', item.id, isTv)
  const tv = isTv ? details.data : undefined
  const seasons = useMemo(() => (tv ? seasonRows(tv, false) : null), [tv])
  const key = titleKey(item.type, item.id)
  const year = yearOfDate(item.releaseDate)

  const facts = {
    availability: availabilityFrom((tv?.mediaInfo ?? item.mediaInfo)?.status),
    requests: requestsFor(item.type, item.id, tv, ui.myRequests),
    userId: ui.userId,
    playable: !!item.jellyfinItemId,
  }
  const base = isTv ? showRowState({ ...facts, seasons }) : filmRowState(facts)
  const { row, sent } = applyOverride(base, ui.flow.overrides.get(key), item.type)
  const ref = { type: item.type, id: item.id, title: item.title ?? '' }

  return (
    <TitleRow
      variant="result"
      rowKey={key}
      posterUrl={item.posterUrl}
      title={item.title ?? ''}
      href={itemDestinationHref(item)}
      sub={isTv ? showLine(t, year, seasonCount(tv)) : filmLine(t, year)}
      status={row.status !== 'none' && <StatusLine status={row.status} sub={statusSubLine(t, row, ui.locale)} />}
      action={
        <RowButton
          action={row.action}
          sent={sent}
          busy={ui.flow.busy.has(key)}
          onRequest={(is4k) => void ui.flow.requestFilm(ref, is4k)}
          onSeasons={() => ui.openSeasons({ id: item.id, title: item.title ?? '', posterUrl: item.posterUrl, year })}
          onCancel={() => row.cancelId != null && void ui.flow.cancel(ref, row.cancelId)}
          onPlay={() => item.jellyfinItemId && ui.play(item.type, item.jellyfinItemId, item.id)}
        />
      }
    />
  )
}
