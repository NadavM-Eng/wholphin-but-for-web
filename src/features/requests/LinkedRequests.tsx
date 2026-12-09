// Request content while signed in to Seerr: the rows' shared state (actions, own requests, why Request is disabled, 4K), the no-rights notice, the list, the seasons dialog and the notice.
import { useCallback, useMemo, useState } from 'react'
import { useTranslate } from '../common/useTranslate'
import { useSeerrSession } from '../../api/seerr'
import { seerrViaServer } from '../../api/seerr/client'
import type { RequestKind } from './KindSwitch'
import { MyRequestsList } from './MyRequestsList'
import { quotaBlocks, quotaDays, usedUpText } from './quota'
import { useMyRequests, useQuota } from './requestQueries'
import { RequestNotice } from './RequestNotice'
import { RequestState } from './RequestState'
import { RequestsUiContext, type RequestsUi, type SeasonsTarget } from './requestsUi'
import { ResultsList } from './ResultsList'
import { SeasonsDialog } from './SeasonsDialog'
import { usePlayTitle } from './usePlayTitle'
import { useBrowseOnlyAccess } from './useBrowseOnlyAccess'
import { useRequestFlow } from './useRequestFlow'

/** Signed in to Seerr: the actions, the rows' shared state, and the list. */
export function LinkedRequests({ q, kind }: { q: string; kind: RequestKind }) {
  const { t, locale } = useTranslate()
  const seerr = useSeerrSession()
  const flow = useRequestFlow(t('web_request_cancel_failed'))
  const my = useMyRequests()
  const quota = useQuota().data
  const play = usePlayTitle()
  const [seasons, setSeasons] = useState<{ target: SeasonsTarget; preselect: number[] } | null>(null)
  const f = seerr.flags
  const canMovie = f.requestMovieEnabled || f.request4kMovieEnabled
  const canTv = f.requestTvEnabled || f.request4kTvEnabled
  const browseOnly = seerrViaServer() && !canMovie && !canTv
  const access = useBrowseOnlyAccess(browseOnly)
  const noRights = access.reason ?? t('web_request_no_permission_title')
  const askAccess = access.ask

  const openSeasons = useCallback((target: SeasonsTarget) => setSeasons({ target, preselect: [] }), [])
  const playTitle = useCallback((type: 'movie' | 'tv', id: string, tmdbId: number) => void play(type, id, tmdbId), [play])
  const myList = my.data
  const ui = useMemo<RequestsUi>(
    () => ({
      flow,
      locale: locale,
      userId: seerr.user?.id ?? null,
      myRequests: myList ?? [],
      blocked: {
        movie: !canMovie ? noRights : quotaBlocks(quota, 'movie') ? usedUpText(t, quotaDays(quota, 'movie')) : null,
        tv: !canTv ? noRights : quotaBlocks(quota, 'tv') ? usedUpText(t, quotaDays(quota, 'tv')) : null,
      },
      film: { normal: f.requestMovieEnabled, fourK: f.request4kMovieEnabled },
      askAccess,
      openSeasons,
      play: playTitle,
    }),
    [flow, locale, seerr.user?.id, myList, canMovie, canTv, noRights, askAccess, quota, t, f.requestMovieEnabled, f.request4kMovieEnabled, openSeasons, playTitle],
  )

  return (
    <RequestsUiContext.Provider value={ui}>
      {browseOnly
        ? access.note
        : !canMovie && !canTv && <RequestState inline icon="info" title={noRights} body={t('web_request_no_permission_body')} state="no-rights" />}
      {q ? <ResultsList q={q} kind={kind} /> : <MyRequestsList kind={kind} />}
      <SeasonsDialog
        target={seasons?.target ?? null}
        preselect={seasons?.preselect}
        onClose={() => setSeasons(null)}
        onSent={(target, r) => flow.seasonsSent({ type: 'tv', id: target.id, title: target.title }, r)}
        onFailed={(target, chosen, e) =>
          flow.seasonsFailed({ type: 'tv', id: target.id, title: target.title }, () => setSeasons({ target, preselect: chosen }), e)
        }
      />
      {access.dialog}
      {flow.notice && <RequestNotice notice={flow.notice} onUndo={() => void flow.undo()} onDismiss={flow.dismissNotice} />}
    </RequestsUiContext.Provider>
  )
}
