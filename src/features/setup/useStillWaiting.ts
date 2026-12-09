// True once something has been waited on for a while (the sign-in page's "Jellyfin is busy, still loading…").
import { useEffect, useState } from 'react'

/** True when `waiting` has stayed true for `afterMs`; false again as soon as it stops. */
export function useStillWaiting(waiting: boolean, afterMs: number): boolean {
  const [late, setLate] = useState(false)
  useEffect(() => {
    if (!waiting) return
    const id = setTimeout(() => setLate(true), afterMs)
    return () => {
      clearTimeout(id)
      setLate(false)
    }
  }, [waiting, afterMs])
  return waiting && late
}
