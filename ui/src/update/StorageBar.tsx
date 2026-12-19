import { barPercent } from './storage'

/** One segmented bar: files (solid), Trash (hatched, so it reads without colour), other on the drive (grey); the rest of the track is free. */
export function StorageBar({ files, trash, other = 0, total, label, small = false }: { files: number; trash: number; other?: number; total: number; label: string; small?: boolean }) {
  return (
    <div className={small ? 'au-bar small' : 'au-bar'} role="img" aria-label={label}>
      {files > 0 && <i className="f" style={{ width: `${barPercent(files, total)}%` }} />}
      {trash > 0 && <i className="t" style={{ width: `${barPercent(trash, total)}%` }} />}
      {other > 0 && <i className="o" style={{ width: `${barPercent(other, total)}%` }} />}
    </div>
  )
}
