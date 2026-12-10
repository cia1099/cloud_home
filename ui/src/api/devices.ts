import { api } from './client'
import type { User } from './auth'

export type DeviceKind = 'computer' | 'phone' | 'tablet'

export interface DeviceSession {
  id: string
  device_label: string
  device_kind: DeviceKind
  ip: string
  /** `password`, `google` or `apple`. */
  auth_method: string
  created_at: string
  last_seen_at: string
  is_current: boolean
  /** First seen recently and not yet confirmed in the chat. */
  is_new: boolean
}

export const listSessions = (signal?: AbortSignal) => api<{ items: DeviceSession[] }>('/me/sessions', { signal }).then((r) => r.items)

export const signOutSession = (id: string) => api<{ ok: true }>(`/me/sessions/${id}`, { method: 'DELETE' })

export const signOutOthers = () => api<{ signed_out: number }>('/me/sessions/sign-out-others', { method: 'POST' })

/** Returns the updated user; `409 CHAT_NOT_LINKED` when no chat is connected. */
export const setApproveNewDevices = (approve_new_devices: boolean) => api<User>('/me/settings', { method: 'PUT', body: { approve_new_devices } })

/** The Devices page was viewed: clears the "Not you?" flag of the other sessions. */
export const markSessionsSeen = () => api<void>('/me/sessions/seen', { method: 'POST' })
