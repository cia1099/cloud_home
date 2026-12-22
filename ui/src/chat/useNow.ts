import { useEffect, useState } from 'react'

/** The current time, refreshed every second until `stopped` (an expired code needs no countdown). */
export function useNow(stopped: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (stopped) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [stopped])
  return now
}
