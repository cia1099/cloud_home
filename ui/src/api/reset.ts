import { api } from './client'

/** Always answers the same for every identifier; only the visitor's IP limit (`RATE_LIMITED`) differs. */
export const requestReset = (identifier: string) => api<{ ok: true }>('/auth/forgot', { method: 'POST', body: { identifier } })

/** Looks at a reset token without using it up; rejects with `RESET_LINK_INVALID` when it is expired, used or unknown. */
export const checkResetLink = (token: string, signal?: AbortSignal) =>
  api<{ valid: true; expires_at: string }>(`/auth/reset/${encodeURIComponent(token)}/check`, { signal })

export const resetPassword = (token: string, newPassword: string) =>
  api<{ ok: true }>('/auth/reset', { method: 'POST', body: { token, new_password: newPassword } })
