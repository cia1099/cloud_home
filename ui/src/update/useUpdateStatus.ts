import { createContext, useContext } from 'react'
import type { UpdateStatus } from '../api/update'

export interface UpdateApi {
  /** Null until the first answer. */
  status: UpdateStatus | null
  /** The last failure of loading the status (cleared by the next success). */
  error: unknown
  refresh: () => void
  /** For callers that already hold a fresher status (a check, an install, a poll). */
  setStatus: (status: UpdateStatus) => void
}

export const UpdateContext = createContext<UpdateApi | null>(null)

export function useUpdateStatus(): UpdateApi {
  const value = useContext(UpdateContext)
  if (!value) throw new Error('useUpdateStatus outside UpdateProvider')
  return value
}

/** True while a newer version is waiting to be installed (the dot on the System Update entry). */
export function useUpdateAvailable(): boolean {
  return useUpdateStatus().status?.available != null
}
