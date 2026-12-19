import { API_BASE, api } from './client'

export type Phase = 'idle' | 'checking' | 'downloading' | 'installing' | 'restarting' | 'failed'
export type Mode = 'manual' | 'auto'
export type Channel = 'stable' | 'beta'

export interface UpdateSettings {
  mode: Mode
  /** `HH:MM-HH:MM`, local time of the box. */
  window: string
  channel: Channel
  check_interval_hours: number
}

export interface UpdateStatus {
  /** False when the box does not run from an install folder (a development copy): nothing can be installed. */
  enabled: boolean
  phase: Phase
  /** The one product version: server and embedded web app. */
  current_version: string
  available: { version: string; notes_url: string; size: number } | null
  last_checked_at: string | null
  last_error: string | null
  /** Read-only for members; changing it needs the administrator password. */
  settings: UpdateSettings
  /** Who started the install that is running: a member name, `chat` (the admin chat button) or null (automatic update, or none running). */
  started_by: string | null
  /** Who installed the last update that took effect: a member name, `chat`, or null (automatic, or never). */
  last_installed_by: string | null
  last_installed_at: string | null
  /** Uploads and downloads running now (a count, never whose). */
  busy_transfers: number
}

/** The literal `started_by` / `last_installed_by` value for an install from the administrator chat. */
export const INSTALLED_FROM_CHAT = 'chat'

/** Status, check and install belong to every signed-in member; the session cookie is enough. */
export const fetchUpdateStatus = (signal?: AbortSignal) => api<UpdateStatus>('/update', { signal })

export const checkForUpdate = () => api<UpdateStatus>('/update/check', { method: 'POST' })

/** `force` (install while transfers run) additionally needs the administrator password. */
export const installUpdate = (force: { password: string } | null) =>
  api<UpdateStatus>('/update/install', {
    method: 'POST',
    body: { force: force !== null },
    ...(force ? { adminPassword: force.password } : {}),
  })

export const saveUpdateSettings = (password: string, change: Partial<Pick<UpdateSettings, 'mode' | 'window' | 'channel'>>) =>
  api<UpdateStatus>('/update/settings', { method: 'PUT', adminPassword: password, body: change })

/** The version the box is running now (`GET /health`), or null when it does not answer. */
export async function fetchServerVersion(signal?: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch(`${API_BASE}/health`, { credentials: 'same-origin', cache: 'no-store', signal })
    if (!response.ok) return null
    const payload = (await response.json()) as { version?: unknown }
    return typeof payload.version === 'string' ? payload.version : null
  } catch {
    return null
  }
}
