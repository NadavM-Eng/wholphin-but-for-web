// The current time for the calendar, moved on once a minute (the Day view's now line, "Late", "aired 4 hours ago").
import { useEffect, useState } from 'react'

export function useNow(stepMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs)
    return () => window.clearInterval(id)
  }, [stepMs])
  return now
}
