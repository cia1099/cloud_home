import { useCallback, useEffect, useRef, useState } from 'react'
import { addToAlbum, type Album } from '../api/collections'
import { errorKey } from '../api/errors'
import { thumbnailUrl } from '../api/files'
import { fetchPhotoPage, type Photo } from '../api/photos'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { LoadError } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { useToast } from '../toast/useToast'

const PAGE = 120

/** "Add Photos": the library as a multi-select grid; the photos already in the album are dimmed (design/collections-spec.md section 3). */
export function PickPhotosDialog({ album, inAlbum, onClose, onAdded }: { album: Album; inAlbum: ReadonlySet<string>; onClose: () => void; onAdded: () => void }) {
  const { t, tn } = useI18n()
  const toast = useToast()
  const [photos, setPhotos] = useState<Photo[]>([])
  const [next, setNext] = useState<string | null | undefined>(undefined)
  const [error, setError] = useState<unknown>(null)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const sentinel = useRef<HTMLDivElement>(null)
  const loading = useRef(false)

  const more = useCallback(
    (cursor: string | null) => {
      if (loading.current) return
      loading.current = true
      setError(null)
      fetchPhotoPage({}, cursor, PAGE).then(
        (page) => {
          setPhotos((prev) => [...prev, ...page.items])
          setNext(page.next)
        },
        (cause: unknown) => setError(cause),
      ).finally(() => (loading.current = false))
    },
    [],
  )

  useEffect(() => more(null), [more])

  useEffect(() => {
    const element = sentinel.current
    if (!element || !next) return
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && more(next), { rootMargin: '400px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [next, more, photos.length])

  const toggle = (id: string) =>
    setSelected((prev) => {
      const copy = new Set(prev)
      if (!copy.delete(id)) copy.add(id)
      return copy
    })

  const add = async () => {
    setBusy(true)
    try {
      const { changed } = await addToAlbum(album.id, [...selected])
      toast({ text: changed === 0 ? t('al.already', { name: album.name }) : tn('al.added', changed, { name: album.name }) })
      onAdded()
      onClose()
    } catch (cause) {
      setFailure(t(errorKey(cause)))
      setBusy(false)
    }
  }

  return (
    <Dialog title={t('al.pick_title', { name: album.name })} wide onClose={onClose}>
      <p className="hint">{t('al.pick_hint')}</p>
      <div className="apgrid" role="listbox" aria-multiselectable="true" aria-label={t('al.add_photos')} aria-busy={next === undefined && !error}>
        {photos.map((photo) => {
          const taken = inAlbum.has(photo.id)
          const on = selected.has(photo.id)
          return (
            <button
              key={photo.id}
              type="button"
              role="option"
              aria-selected={on || taken}
              aria-disabled={taken}
              aria-label={photo.name}
              className={`apt${on ? ' on' : ''}${taken ? ' off' : ''}`}
              style={{ backgroundImage: `url(${thumbnailUrl(photo.id, 256)})` }}
              onClick={() => !taken && toggle(photo.id)}
            >
              <span className="tk2">
                <Icon name="check" size={14} />
              </span>
            </button>
          )
        })}
        <div ref={sentinel} className="apsent" />
      </div>
      {error !== null && <LoadError error={error} onRetry={() => more(next ?? null)} />}
      {failure && (
        <p className="hint err" role="alert">
          <Icon name="alert" size={14} />
          {failure}
        </p>
      )}
      <div className="row-end">
        <button type="button" className="btn plain" onClick={onClose}>
          {t('files.cancel')}
        </button>
        <button type="button" className="btn primary" disabled={busy || selected.size === 0} onClick={() => void add()}>
          {tn('al.add_n', selected.size)}
        </button>
      </div>
    </Dialog>
  )
}
