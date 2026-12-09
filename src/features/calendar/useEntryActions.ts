// What a calendar entry can do (Play, Go to show or film, Go to episode, Request with Undo: a film in one press, a show through Request content's seasons dialog) and whether each applies, shared by the details dialog, the right-click menu and the rows.
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNav, nav } from '../../app/nav'
import { toast } from '../../app/toast'
import { buildItemImageUrl } from '../../api/images'
import { invalidateSeerr, seerrApi, useSeerrSession, type MediaRequest } from '../../api/seerr'
import { useSession } from '../../api/session'
import { dp } from '../../theme/scale'
import type { SeasonsTarget } from '../requests/requestsUi'
import { useProviderLookup } from './api'
import { isRequested, requestKey } from './calendarEntries'
import { canPlay, providerLookups, resolvePlayTarget } from './playTarget'
import type { CalendarEntry } from './types'

/** Why Request is not offered, or null when it is. */
export type RequestBlock = 'library' | 'requested' | 'unlinked' | 'notAllowed' | 'noId' | null

export interface RequestNoticeState {
  title: string
  requestId: number
  key: string
}

/** The show whose seasons dialog is open (a show's Request), with the episode's season ticked. */
export interface SeasonsRequest {
  target: SeasonsTarget
  key: string
  preselect: number[]
}

export interface EntryActions {
  canPlay: (e: CalendarEntry) => boolean
  play: (e: CalendarEntry) => Promise<void>
  /** Jellyfin page of the show or film, else its Discover page when Seerr knows it. */
  goToTitle: (e: CalendarEntry) => Promise<void>
  canGoToEpisode: (e: CalendarEntry) => boolean
  goToEpisode: (e: CalendarEntry) => Promise<void>
  requestBlock: (e: CalendarEntry, requested: ReadonlySet<string> | undefined) => RequestBlock
  request: (e: CalendarEntry) => Promise<void>
  undo: () => Promise<void>
  /** The notice after a request (5 s, with Undo). */
  notice: RequestNoticeState | null
  dismissNotice: () => void
  /** Requests sent from this page, so "Requested" shows before Seerr's list is read again. */
  sent: ReadonlySet<string>
  /** A show's Request opens the same seasons dialog as Request content. */
  seasons: SeasonsRequest | null
  closeSeasons: () => void
  seasonsSent: (r: MediaRequest) => void
  seasonsFailed: () => void
}

export function useEntryActions(): EntryActions {
  const { t } = useTranslation()
  const go = useNav()
  const lookup = useProviderLookup()
  const seerr = useSeerrSession()
  const session = useSession()
  const client = useQueryClient()
  const [notice, setNotice] = useState<RequestNoticeState | null>(null)
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set())
  const [seasons, setSeasons] = useState<SeasonsRequest | null>(null)

  const play = useCallback(
    async (e: CalendarEntry) => {
      const id = await resolvePlayTarget(e, lookup)
      if (!id) {
        toast(t('web_calendar_not_found'))
        return
      }
      // only the series was found: its page, not a play of the whole show
      if (e.event.type === 'Series' && id === e.event.itemId) go.item(id)
      else go.play(id)
    },
    [lookup, go, t],
  )

  const goToTitle = useCallback(
    async (e: CalendarEntry) => {
      const ev = e.event
      if (ev.itemId) return go.item(ev.itemId)
      const series = providerLookups(ev).find((q) => q.types !== 'Episode')
      const found = series ? await lookup(series).catch(() => null) : null
      if (found) return go.item(found)
      if (seerr.active && ev.tmdbId) return go.to(nav.discoverItem(ev.type === 'Series' ? 'tv' : 'movie', ev.tmdbId))
      toast(t('web_calendar_not_found'))
    },
    [go, lookup, seerr.active, t],
  )

  const goToEpisode = useCallback(
    async (e: CalendarEntry) => {
      const ev = e.event
      if (ev.itemEpisodeId) return go.item(ev.itemEpisodeId)
      const q = providerLookups(ev).find((x) => x.types === 'Episode')
      const found = q ? await lookup(q).catch(() => null) : null
      if (found) go.item(found)
      else toast(t('web_calendar_not_found'))
    },
    [go, lookup, t],
  )

  const requestBlock = useCallback(
    (e: CalendarEntry, requested: ReadonlySet<string> | undefined): RequestBlock => {
      const key = requestKey(e.event)
      if (e.available) return 'library'
      if ((key && sent.has(key)) || isRequested(e, requested)) return 'requested'
      if (!seerr.active) return 'unlinked'
      if (!key) return 'noId'
      const allowed = e.event.type === 'Series' ? seerr.flags.requestTvEnabled : seerr.flags.requestMovieEnabled
      return allowed ? null : 'notAllowed'
    },
    [sent, seerr.active, seerr.flags],
  )

  const request = useCallback(
    async (e: CalendarEntry) => {
      const ev = e.event
      const key = requestKey(ev)
      if (!key || ev.tmdbId == null) return
      // a show: choose the seasons (the episode's own season ticked), as on Request content
      if (ev.type === 'Series') {
        setSeasons({
          // the seasons dialog's poster: the show's picture as the details show it (the server's own, else the
          // plugin's); without either the dialog asks Seerr for the show's poster
          target: {
            id: ev.tmdbId,
            title: ev.title,
            posterUrl: (ev.itemId ? buildItemImageUrl(session?.api.basePath, ev.itemId, 'Primary', { maxWidth: Math.round(dp(64) * 2) }) : null) || ev.posterUrl || null,
            year: null,
          },
          key,
          preselect: ev.seasonNumber != null && ev.seasonNumber > 0 ? [ev.seasonNumber] : [],
        })
        return
      }
      try {
        const res = await seerrApi.createRequest({ mediaType: 'movie', mediaId: ev.tmdbId })
        setSent((s) => new Set(s).add(key))
        setNotice({ title: ev.title, requestId: res.id, key })
        void invalidateSeerr(client)
      } catch {
        toast(t('web_calendar_request_failed'))
      }
    },
    [client, t, session?.api.basePath],
  )

  const undo = useCallback(async () => {
    const n = notice
    setNotice(null)
    if (!n) return
    try {
      await seerrApi.deleteRequest(n.requestId)
      setSent((s) => {
        const next = new Set(s)
        next.delete(n.key)
        return next
      })
      void invalidateSeerr(client)
    } catch {
      toast(t('web_calendar_request_failed'))
    }
  }, [notice, client, t])

  const dismissNotice = useCallback(() => setNotice(null), [])
  const closeSeasons = useCallback(() => setSeasons(null), [])
  const seasonsSent = useCallback(
    (r: MediaRequest) => {
      if (!seasons) return
      const { key, target } = seasons
      setSent((s) => new Set(s).add(key))
      setNotice({ title: target.title, requestId: r.id, key })
      void invalidateSeerr(client)
    },
    [seasons, client],
  )
  const seasonsFailed = useCallback(() => toast(t('web_calendar_request_failed')), [t])

  return {
    canPlay,
    play,
    goToTitle,
    canGoToEpisode: (e) => e.event.type === 'Series' && !e.collapsed && (!!e.event.itemEpisodeId || e.available),
    goToEpisode,
    requestBlock,
    request,
    undo,
    notice,
    dismissNotice,
    sent,
    seasons,
    closeSeasons,
    seasonsSent,
    seasonsFailed,
  }
}
