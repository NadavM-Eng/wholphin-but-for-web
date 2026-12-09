// Live channels of the admin panel's waiting lists (sign-ups, Seerr access): one stream from our server while a list is on screen; each change reads it again, and the minute poll runs only while the stream is down.
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import type { SignupAdminApi } from '../../../api/signup'

/** Changes that arrive within this window are read once, at its end. */
export const CHANGE_COALESCE_MS = 300

/** A live stream's shape: `changed {rev}` events, and up / down. Shared by the sign-up and Seerr-access admin streams. */
export type LiveEvents = (onChange: (rev: number) => void, signal: AbortSignal, onStatus?: (up: boolean) => void) => Promise<void>

type Events = SignupAdminApi['events']

interface Stream {
  count: number
  stop: () => void
}

/** One live channel: a shared stream, its up / down state, and the hooks that keep it open while something shows it. */
export interface LiveChannel {
  join(events: LiveEvents, refetch: () => void): () => void
  isUp(): boolean
  useUp(): boolean
  useLive(enabled: boolean, events: LiveEvents | undefined, refetch: (qc: QueryClient) => void): void
}

export function createLiveChannel(): LiveChannel {
  let stream: Stream | null = null
  let up = false
  const upListeners = new Set<() => void>()
  const setUp = (next: boolean) => {
    if (next === up) return
    up = next
    for (const l of upListeners) l()
  }

  /**
   * Opens the stream (or joins the open one) and returns the function that leaves it; the stream closes when the last
   * one left. `refetch` is called after changes, folded over `CHANGE_COALESCE_MS`; a revision already seen (the one
   * every reconnect starts with, when nothing changed meanwhile) reads nothing.
   */
  const join = (events: LiveEvents, refetch: () => void): (() => void) => {
    if (!stream) {
      const abort = new AbortController()
      let lastRev: number | null = null
      let timer: ReturnType<typeof setTimeout> | null = null
      const onChange = (rev: number) => {
        if (rev === lastRev) return
        lastRev = rev
        // the first revision is read too: something may have changed between the page's own read and the stream opening
        if (timer) return
        timer = setTimeout(() => {
          timer = null
          refetch()
        }, CHANGE_COALESCE_MS)
      }
      void events(onChange, abort.signal, setUp).catch(() => setUp(false))
      stream = {
        count: 0,
        stop: () => {
          abort.abort()
          if (timer) clearTimeout(timer)
          setUp(false)
        },
      }
    }
    const s = stream
    s.count += 1
    let done = false
    return () => {
      if (done) return
      done = true
      s.count -= 1
      if (s.count === 0) {
        s.stop()
        if (stream === s) stream = null
      }
    }
  }

  const subscribe = (l: () => void) => {
    upListeners.add(l)
    return () => {
      upListeners.delete(l)
    }
  }

  return {
    join,
    isUp: () => up,
    useUp: () => useSyncExternalStore(subscribe, () => up),
    useLive(enabled, events, refetch) {
      const qc = useQueryClient()
      useEffect(() => {
        if (!enabled || !events) return
        return join(events, () => refetch(qc))
      }, [enabled, events, qc, refetch])
    },
  }
}

/** The sign-up waiting list's channel. */
const signups = createLiveChannel()

/** Opens the sign-up stream (or joins it); see `LiveChannel.join`. */
export function joinSignupLive(events: Events, refetch: () => void): () => void {
  return signups.join(events, refetch)
}

/** True while the stream is open: the list then needs no poll. */
export function signupLiveUp(): boolean {
  return signups.isUp()
}

/** `signupLiveUp` as a hook. */
export function useSignupLiveUp(): boolean {
  return signups.useUp()
}

/** Keeps the stream open while the calling component is mounted (the sign-ups panel, the settings page). */
export function useSignupLive(enabled: boolean, events: Events | undefined, refetch: (qc: QueryClient) => void): void {
  signups.useLive(enabled, events, refetch)
}
