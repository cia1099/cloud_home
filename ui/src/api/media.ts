import { api } from './client'
import type { Subtitle } from './files'

/** `GET …/media`: what the server knows about an audio or video file (fields it cannot read are null). */
export interface MediaInfo {
  kind: 'video' | 'audio'
  duration_seconds: number | null
  width: number | null
  height: number | null
  title: string | null
  artist: string | null
  album: string | null
  /** Whether `posterUrl` has a picture: a video frame, or the cover art inside an audio file. */
  has_poster: boolean
}

/** Where one media file's info, poster and subtitles live: own files, files shared with you, or a public link. */
export interface MediaApi {
  info: (signal?: AbortSignal) => Promise<MediaInfo>
  /** JPEG, 404 when `has_poster` is false. Immutable, so the browser caches it for good. */
  posterUrl: string
  subtitles: (signal?: AbortSignal) => Promise<Subtitle[]>
  /** One subtitle as WebVTT (the server converts SRT), for a `<track src>`. */
  subtitleUrl: (subtitleId: string) => string
}

const enc = encodeURIComponent

function endpoints(base: string): MediaApi {
  return {
    info: (signal) => api<MediaInfo>(`${base}/media`, { signal }),
    posterUrl: `/api/v1${base}/poster`,
    subtitles: (signal) => api<{ items: Subtitle[] }>(`${base}/subtitles`, { signal }).then((r) => r.items),
    subtitleUrl: (subtitleId) => `/api/v1${base}/subtitles/${enc(subtitleId)}`,
  }
}

export const ownMedia = (fileId: string): MediaApi => endpoints(`/files/${enc(fileId)}`)

export const receivedMedia = (shareId: string, fileId: string): MediaApi => endpoints(`/shares/received/${enc(shareId)}/files/${enc(fileId)}`)

export const publicMedia = (token: string): MediaApi => endpoints(`/public/shares/${enc(token)}`)

/** `GET /media/capabilities`: which ffmpeg the box uses and what it can do, with plain-English notes from the server. */
export interface Capabilities {
  ffmpeg: { source: 'system' | 'downloaded' | 'none'; version: string | null; license: string | null; message: string }
  formats: { id: string; name: string; can_read: boolean | null; can_write: boolean | null; note: string }[]
  features: { id: string; available: boolean; message: string }[]
}

export const getCapabilities = (signal?: AbortSignal) => api<Capabilities>('/media/capabilities', { signal })
