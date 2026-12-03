import { useMemo, useState } from 'react'
import { thumbnailUrl, type FileItem } from '../api/files'
import { ownMedia } from '../api/media'
import { Icon, type IconName } from '../components/Icon'
import { formatClock } from '../player/model'
import { useMediaInfo } from './mediaInfo'
import { FolderIcon } from './FolderIcon'
import { folderColorOf } from './folderColor'
import { kindOf, type Kind } from './model'

const KIND_ICON: Record<Exclude<Kind, 'folder'>, IconName> = {
  image: 'image',
  video: 'video',
  audio: 'music',
  pdf: 'pdf',
  doc: 'doc',
  sheet: 'doc',
  zip: 'zip',
  file: 'file',
}

/** Folder icon, server thumbnail for images, or a coloured kind glyph. `size` is the glyph size in px (the width, for folders). */
export function FileGlyph({ item, size, thumbnail = false }: { item: Pick<FileItem, 'id' | 'file_type' | 'name' | 'mime_type'> & { color?: string | null }; size: number; thumbnail?: boolean }) {
  const [thumbFailed, setThumbFailed] = useState(false)
  const kind = kindOf(item)
  if (kind === 'folder') return <FolderIcon color={folderColorOf(item.color)} size={size} />
  if (kind === 'image' && thumbnail && !thumbFailed) {
    return <img className="art" src={thumbnailUrl(item.id)} alt="" loading="lazy" draggable={false} onError={() => setThumbFailed(true)} />
  }
  if ((kind === 'video' || kind === 'audio') && thumbnail) return <MediaThumb item={item} kind={kind} size={size} />
  return <Glyph kind={kind} size={size} />
}

function Glyph({ kind, size }: { kind: Exclude<Kind, 'folder'>; size: number }) {
  return (
    <span className={`fileglyph kind-${kind}`} style={{ width: size, height: size }}>
      <Icon name={KIND_ICON[kind]} size={Math.round(size * 0.55)} />
    </span>
  )
}

/** A video's poster frame or an audio file's cover art once the server has made it, otherwise the plain glyph; the duration sits in a corner badge. */
function MediaThumb({ item, kind, size }: { item: Pick<FileItem, 'id'>; kind: 'video' | 'audio'; size: number }) {
  const media = useMemo(() => ownMedia(item.id), [item.id])
  const info = useMediaInfo(media)
  const [failed, setFailed] = useState(false)
  const seconds = info?.duration_seconds
  return (
    <>
      {info?.has_poster && !failed ? <img className="art" src={media.posterUrl} alt="" loading="lazy" draggable={false} onError={() => setFailed(true)} /> : <Glyph kind={kind} size={size} />}
      {seconds != null && seconds > 0 && (
        <span className="dur num" aria-hidden="true">
          {formatClock(seconds)}
        </span>
      )}
    </>
  )
}

/** The length of a video or song as a quiet line under its name in a list row; nothing until the server knows it. */
export function MediaDuration({ item }: { item: Pick<FileItem, 'id' | 'file_type' | 'name' | 'mime_type'> }) {
  const kind = kindOf(item)
  const media = useMemo(() => ownMedia(item.id), [item.id])
  const info = useMediaInfo(kind === 'video' || kind === 'audio' ? media : null)
  const seconds = info?.duration_seconds
  return seconds != null && seconds > 0 ? <span className="sub dur num">{formatClock(seconds)}</span> : null
}
