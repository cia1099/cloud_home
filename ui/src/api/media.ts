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
  /** Converting a file the browser cannot play into H.264/AAC MP4 on the box. */
  transcode: {
    status: (signal?: AbortSignal) => Promise<TranscodeStatus>
    /** Idempotent: asking again while a job exists returns its status. */
    start: () => Promise<TranscodeStatus>
    /** video/mp4 with Range, available once the state is `ready`. */
    streamUrl: string
  }
}

export interface TranscodeStatus {
  state: 'unavailable' | 'idle' | 'queued' | 'running' | 'ready' | 'failed'
  /** 0 to 1, only while running and only when the length is known. */
  progress: number | null
  /** Why it is unavailable or failed: `TRANSCODE_DISABLED`, `TRANSCODE_NO_FFMPEG`, `TRANSCODE_FAILED`. */
  code: string | null
  message: string
}

const enc = encodeURIComponent

function endpoints(base: string): MediaApi {
  return {
    info: (signal) => api<MediaInfo>(`${base}/media`, { signal }),
    posterUrl: `/api/v1${base}/poster`,
    subtitles: (signal) => api<{ items: Subtitle[] }>(`${base}/subtitles`, { signal }).then((r) => r.items),
    subtitleUrl: (subtitleId) => `/api/v1${base}/subtitles/${enc(subtitleId)}`,
    transcode: {
      status: (signal) => api<TranscodeStatus>(`${base}/transcode`, { signal }),
      start: () => api<TranscodeStatus>(`${base}/transcode`, { method: 'POST' }),
      streamUrl: `/api/v1${base}/transcode/stream`,
    },
  }
}

export const ownMedia = (fileId: string): MediaApi => endpoints(`/files/${enc(fileId)}`)

export const receivedMedia = (shareId: string, fileId: string): MediaApi => endpoints(`/shares/received/${enc(shareId)}/files/${enc(fileId)}`)

/** A public link: the shared file itself, or (`fileId`) a file inside the shared folder. */
export const publicMedia = (token: string, fileId?: string): MediaApi => endpoints(`/public/shares/${enc(token)}${fileId ? `/files/${enc(fileId)}` : ''}`)

/** `GET /media/capabilities`: which ffmpeg the box uses and what it can do, with plain-English notes from the server. */
export interface Capabilities {
  ffmpeg: { source: 'system' | 'downloaded' | 'none'; version: string | null; license: string | null; message: string }
  formats: { id: string; name: string; can_read: boolean | null; can_write: boolean | null; note: string }[]
  features: { id: string; available: boolean; message: string }[]
  /** The server's master switch for converting videos. */
  transcode_enabled: boolean
  install: FfmpegInstall
}

/** The "install the full ffmpeg" job. After a successful install the phase is back to `idle`. */
export interface FfmpegInstall {
  /** A trusted build exists for this computer. */
  available: boolean
  phase: 'idle' | 'downloading' | 'verifying' | 'testing' | 'failed'
  version: string | null
  license: string | null
  publisher: string | null
  size_bytes: number | null
  last_error: string | null
  message: string
}

export const getCapabilities = (signal?: AbortSignal) => api<Capabilities>('/media/capabilities', { signal })

/** Administrator only: starts downloading and testing the pinned ffmpeg build; watch `install.phase` in the capabilities. */
export const installFfmpeg = (password: string) => api<Capabilities>('/admin/media/ffmpeg/install', { method: 'POST', adminPassword: password })
