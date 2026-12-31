import { useCallback, useEffect, useRef } from 'react'

/** Calls `run` at once, then at most every `ms`: what comes in between is made up for at the end of the wait. */
export function useThrottled(run: () => void, ms: number): () => void {
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })
  const last = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return useCallback(() => {
    if (timer.current !== undefined) return
    const call = () => {
      timer.current = undefined
      last.current = Date.now()
      latest.current()
    }
    const wait = last.current + ms - Date.now()
    if (wait <= 0) call()
    else timer.current = window.setTimeout(call, wait)
  }, [ms])
}
