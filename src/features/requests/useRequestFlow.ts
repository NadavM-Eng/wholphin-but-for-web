// What the Request content page does: request a film in one press, take a show's request from the seasons dialog, cancel, and Undo or Try again from the 5-second notice; rows change at once.
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useMemo, useRef, useState } from 'react'
import { invalidateSeerr, requestRefusal, RequestStatus, seerrApi, type MediaRequest, type RequestRefusal } from '../../api/seerr'
import { toast } from '../../app/toast'

/** `${type}:${tmdbId}`: one title, whichever list it is in. */
export const titleKey = (type: 'movie' | 'tv', id: number) => `${type}:${id}`

/** How a row looks before Seerr's own answer is read again. */
export type Override =
  | { kind: 'sent'; status: 'waiting' | 'approved'; at: string }
  | { kind: 'failed' }
  | { kind: 'cancelled' }

export type Notice =
  | { kind: 'done'; key: string; title: string; requestId: number }
  | { kind: 'failed'; key: string; title: string; retry: () => void; reason?: RequestRefusal | null }

export interface TitleRef {
  type: 'movie' | 'tv'
  id: number
  title: string
}

export interface RequestFlow {
  overrides: ReadonlyMap<string, Override>
  /** Titles with a call in flight (their button waits). */
  busy: ReadonlySet<string>
  notice: Notice | null
  requestFilm: (t: TitleRef, is4k: boolean) => Promise<void>
  /** The seasons dialog sent a request. */
  seasonsSent: (t: TitleRef, request: MediaRequest) => void
  /** The seasons dialog's request failed; Try again opens it again (not when Seerr refused it for good). */
  seasonsFailed: (t: TitleRef, retry: () => void, error?: unknown) => void
  cancel: (t: TitleRef, requestId: number) => Promise<void>
  undo: () => Promise<void>
  dismissNotice: () => void
}

const sentStatus = (r: MediaRequest) => (r.status === RequestStatus.APPROVED ? 'approved' : 'waiting')

export function useRequestFlow(cancelFailedText: string): RequestFlow {
  const client = useQueryClient()
  const [overrides, setOverrides] = useState<ReadonlyMap<string, Override>>(new Map())
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState<Notice | null>(null)
  // a second press while the first call is in flight is ignored (no double request)
  const inFlight = useRef(new Set<string>())

  const setOverride = useCallback((key: string, o: Override | null) => {
    setOverrides((m) => {
      const next = new Map(m)
      if (o) next.set(key, o)
      else next.delete(key)
      return next
    })
  }, [])

  const run = useCallback(async (key: string, fn: () => Promise<void>) => {
    if (inFlight.current.has(key)) return
    inFlight.current.add(key)
    setBusy((s) => new Set(s).add(key))
    try {
      await fn()
    } finally {
      inFlight.current.delete(key)
      setBusy((s) => {
        const next = new Set(s)
        next.delete(key)
        return next
      })
    }
  }, [])

  const sent = useCallback(
    (t: TitleRef, r: MediaRequest) => {
      const key = titleKey(t.type, t.id)
      // this device's own clock: "You asked just now" must not depend on the server's clock
      setOverride(key, { kind: 'sent', status: sentStatus(r), at: new Date().toISOString() })
      setNotice({ kind: 'done', key, title: t.title, requestId: r.id })
      void invalidateSeerr(client)
    },
    [client, setOverride],
  )

  /** A refusal (already asked for, or still listed as in the library) says why and leaves the row to Seerr's answer. */
  const failed = useCallback(
    (t: TitleRef, retry: () => void, e?: unknown) => {
      const key = titleKey(t.type, t.id)
      const reason = requestRefusal(e)
      setOverride(key, reason ? null : { kind: 'failed' })
      setNotice({ kind: 'failed', key, title: t.title, retry, reason })
      // a reached limit shows on the quota line
      void invalidateSeerr(client)
    },
    [client, setOverride],
  )

  const requestFilm = useCallback(
    (t: TitleRef, is4k: boolean) => {
      const key = titleKey(t.type, t.id)
      const attempt = (): Promise<void> =>
        run(key, async () => {
          try {
            const r = await seerrApi.createRequest({ mediaType: 'movie', mediaId: t.id, is4k: is4k || undefined })
            sent(t, r)
          } catch (e) {
            failed(t, () => void attempt(), e)
          }
        })
      return attempt()
    },
    [run, sent, failed],
  )


  const cancel = useCallback(
    (t: TitleRef, requestId: number) => {
      const key = titleKey(t.type, t.id)
      return run(key, async () => {
        setOverride(key, { kind: 'cancelled' })
        try {
          await seerrApi.deleteRequest(requestId)
          await invalidateSeerr(client)
        } catch {
          toast(cancelFailedText, { long: true })
        } finally {
          setOverride(key, null)
        }
      })
    },
    [run, setOverride, client, cancelFailedText],
  )

  const dismissNotice = useCallback(() => {
    // the row now shows Seerr's own answer ("Cancel request" for a request still waiting)
    if (notice?.kind === 'done') setOverride(notice.key, null)
    setNotice(null)
  }, [notice, setOverride])

  const undo = useCallback(async () => {
    const n = notice
    if (n?.kind !== 'done') return
    setNotice(null)
    setOverride(n.key, { kind: 'cancelled' })
    try {
      await seerrApi.deleteRequest(n.requestId)
      await invalidateSeerr(client)
    } catch {
      toast(cancelFailedText, { long: true })
    } finally {
      setOverride(n.key, null)
    }
  }, [notice, setOverride, client, cancelFailedText])

  return useMemo(
    () => ({ overrides, busy, notice, requestFilm, seasonsSent: sent, seasonsFailed: failed, cancel, undo, dismissNotice }),
    [overrides, busy, notice, requestFilm, sent, failed, cancel, undo, dismissNotice],
  )
}
