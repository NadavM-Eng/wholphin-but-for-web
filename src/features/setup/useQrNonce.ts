// The short-lived number a Quick Connect QR carries for one-tap sign-in at home: asked of our server at once and every 30 s while the page is visible; none (the plain page link) when the server gives none.
import { useEffect, useState } from 'react'
import { issueQrNonce, QcHttpError } from '../../api/qcPopup/client'
import type { QcDevice } from '../../api/qcPopup/types'

/** A new number every 30 s; each lives 60 s on our server, so a scan just before a refresh still works. */
export const QR_REFRESH_MS = 30_000

/** A number for the QR; "away" when our server gave none (the screen is not at home); null: the plain page link. */
export type QrNonce = { nonce: string; device: QcDevice } | { away: true } | null

/**
 * Not at home, the feature off, or our server full: no number, and this code is not asked about again (security
 * review 8, T2). A failed request keeps nothing and tries again at the next refresh; a server without the route (one-tap
 * off, the dev server) stops it. A hidden page does not ask; it asks at once on becoming visible.
 *
 * It asks our server itself rather than trusting /config.json: the app reads that once, when the page opens, so a
 * sign-in page left open since before the feature was switched on never asked.
 */
export function useQrNonce(code: string | null): QrNonce {
  const [state, setState] = useState<{ code: string | null; value: QrNonce }>({ code: null, value: null })
  useEffect(() => {
    if (!code) return
    let stopped = false
    let abort: AbortController | null = null
    let timer: ReturnType<typeof setInterval> | null = null
    const ask = async () => {
      if (stopped || document.visibilityState === 'hidden') return
      abort?.abort()
      const mine = new AbortController()
      abort = mine
      try {
        const r = await issueQrNonce(mine.signal)
        if (mine.signal.aborted || stopped) return
        if (r.nonce === null) {
          stopped = true
          if (timer) clearInterval(timer)
          setState({ code, value: { away: true } })
          return
        }
        setState({ code, value: { nonce: r.nonce, device: r.device } })
      } catch (e) {
        if (mine.signal.aborted) return
        setState({ code, value: null })
        // no such route here (404, or the dev server's index.html): stop asking for this code
        if (e instanceof QcHttpError && (e.status === 404 || e.status === 200)) {
          stopped = true
          if (timer) clearInterval(timer)
        }
      }
    }
    void ask()
    timer = setInterval(() => void ask(), QR_REFRESH_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void ask()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      abort?.abort()
      if (timer) clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [code])
  // a number belongs to the code it was asked for
  return state.code === code ? state.value : null
}
