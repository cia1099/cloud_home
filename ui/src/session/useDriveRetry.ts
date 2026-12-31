import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchMe } from '../api/auth'
import { ApiError } from '../api/client'

const DRIVE_RETRY_MS = 5000

/**
 * Calls `ask` once, 5 s after `waiting` last changed; a hidden tab keeps the question until it is shown. Nothing happens
 * while `waiting` is null. The one clock behind every page that waits for the drive.
 */
export function useDriveTimer(waiting: object | null, ask: () => void): void {
  const latest = useRef(ask)
  useEffect(() => {
    latest.current = ask
  })
  useEffect(() => {
    if (!waiting) return
    const run = () => {
      if (document.visibilityState === 'hidden') return
      document.removeEventListener('visibilitychange', run)
      latest.current()
    }
    const timer = window.setTimeout(() => {
      document.addEventListener('visibilitychange', run)
      run()
    }, DRIVE_RETRY_MS)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', run)
    }
  }, [waiting])
}

/**
 * While `error` says the drive is not connected, asks the box until it has it again, then calls `onBack` to load the page.
 * The page is not touched before that, so it does not flicker. `/health` answers without the drive: the session is asked
 * for, and a 401 is an answer from a box that has its drive too.
 */
export function useDriveReturn(error: unknown, onBack: () => void): void {
  const missing = error instanceof ApiError && error.code === 'DRIVE_UNAVAILABLE' ? error : null
  const [unanswered, setUnanswered] = useState(0)
  const waiting = useMemo(() => (missing ? { missing, unanswered } : null), [missing, unanswered])
  useDriveTimer(waiting, () => {
    fetchMe().then(onBack, (answer: unknown) => {
      if (answer instanceof ApiError && answer.status === 401) onBack()
      else setUnanswered((n) => n + 1)
    })
  })
}
