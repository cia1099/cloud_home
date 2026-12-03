import type { Capabilities } from '../api/media'
import type { MessageKey } from '../i18n/messages/en'

export type Access = 'both' | 'read' | 'write' | 'none'

/** What ffmpeg can do with a format; `null` means "does not apply" (HLS and fragmented MP4 are output only). */
export function accessOf(format: Pick<Capabilities['formats'][number], 'can_read' | 'can_write'>): Access {
  const read = format.can_read === true
  const write = format.can_write === true
  if (read && write) return 'both'
  if (read) return 'read'
  if (write) return 'write'
  return 'none'
}

export const ACCESS_LABEL: Record<Access, MessageKey> = {
  both: 'md.rw.both',
  read: 'md.rw.read',
  write: 'md.rw.write',
  none: 'md.rw.none',
}

export const SOURCE_LABEL: Record<Capabilities['ffmpeg']['source'], MessageKey> = {
  system: 'md.src.system',
  downloaded: 'md.src.downloaded',
  none: 'md.src.none',
}

const FEATURE_LABEL: Record<string, MessageKey> = {
  video_posters: 'md.f.video_posters',
  audio_covers: 'md.f.audio_covers',
  transcode_h264: 'md.f.transcode_h264',
}

const FORMAT_LABEL: Record<string, MessageKey> = {
  h264: 'md.fmt.h264',
  hevc: 'md.fmt.hevc',
  aac: 'md.fmt.aac',
  mp3: 'md.fmt.mp3',
  mjpeg: 'md.fmt.mjpeg',
  hls: 'md.fmt.hls',
  fmp4: 'md.fmt.fmp4',
}

/** The message key for a feature or format by its stable id; null for an id this app does not know yet. */
export const featureLabel = (id: string): MessageKey | null => FEATURE_LABEL[id] ?? null
export const formatLabel = (id: string): MessageKey | null => FORMAT_LABEL[id] ?? null
