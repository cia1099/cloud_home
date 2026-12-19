import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchUpdateStatus, type UpdateStatus } from '../api/update'
import { useStreamEvent } from '../sse/useEventStream'
import { UpdateContext, type UpdateApi } from './useUpdateStatus'

/** The box's update status for every signed-in member: the sidebar dot and the System Update page read the same copy. */
export function UpdateProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<UpdateStatus | null>(null)
  const [error, setError] = useState<unknown>(null)

  const refresh = useCallback((signal?: AbortSignal) => {
    fetchUpdateStatus(signal).then(
      (next) => {
        setStatus(next)
        setError(null)
      },
      (cause: unknown) => {
        if (!signal?.aborted) setError(cause)
      },
    )
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])
  useStreamEvent('update', () => refresh())

  const value = useMemo<UpdateApi>(() => ({ status, error, refresh: () => refresh(), setStatus }), [status, error, refresh])
  return <UpdateContext value={value}>{children}</UpdateContext>
}
