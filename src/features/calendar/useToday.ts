// Local midnight of today, which moves on by itself when the day changes while the calendar is open.
import { useEffect, useState } from 'react'
import { addDays, startOfDay } from './calendarDates'

export function useToday(): Date {
  const [today, setToday] = useState(() => startOfDay(new Date()))
  useEffect(() => {
    // a second past the next midnight; timers may run late in a background tab, which only delays the change
    const wait = addDays(today, 1).getTime() - Date.now() + 1000
    const id = window.setTimeout(() => setToday(startOfDay(new Date())), Math.max(1000, wait))
    return () => window.clearTimeout(id)
  }, [today])
  return today
}
