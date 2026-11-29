import { useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { thumbnailUrl } from '../api/files'
import type { Photo } from '../api/photos'
import { Icon } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { moveItem, stepIndex } from './arrange'

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const

/**
 * The Arrange mode of a manual album: a uniform grid whose tiles are dragged (mouse) or picked up with Space and
 * moved with the arrow keys. `onChange` gets the new order each time a tile is dropped.
 */
export function ArrangeGrid({ photos: initial, onChange }: { photos: readonly Photo[]; onChange: (next: Photo[]) => void }) {
  const { t } = useI18n()
  const grid = useRef<HTMLDivElement>(null)
  const [photos, setPhotos] = useState<readonly Photo[]>(initial)
  const [focus, setFocus] = useState(0)
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  const [picked, setPicked] = useState<{ index: number; before: readonly Photo[] } | null>(null)
  const [note, setNote] = useState('')

  const columns = () => Math.max(1, getComputedStyle(grid.current ?? document.body).gridTemplateColumns.split(' ').length)
  const focusTile = (index: number) => {
    setFocus(index)
    requestAnimationFrame(() => grid.current?.querySelectorAll<HTMLElement>('[role=option]')[index]?.focus())
  }

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const arrow = ARROWS.find((key) => key === event.key)
    if (event.key === ' ') {
      event.preventDefault()
      if (!picked) {
        setPicked({ index, before: photos })
        setNote(t('al.picked', { name: photos[index].name, n: index + 1, total: photos.length }))
      } else {
        setPicked(null)
        setNote(t('al.dropped', { n: index + 1 }))
        onChange([...photos])
      }
    } else if (event.key === 'Escape' && picked) {
      event.preventDefault()
      event.stopPropagation()
      setPhotos(picked.before)
      setPicked(null)
      focusTile(picked.index)
    } else if (arrow) {
      event.preventDefault()
      const target = stepIndex(index, arrow, columns(), photos.length, getComputedStyle(document.documentElement).direction === 'rtl')
      if (picked) {
        setPhotos(moveItem(photos, index, target))
        setNote(t('al.moved', { n: target + 1, total: photos.length }))
      }
      focusTile(target)
    }
  }

  const onDrop = (event: DragEvent, to: number) => {
    event.preventDefault()
    if (drag && drag.from !== to) {
      const next = moveItem(photos, drag.from, to)
      setPhotos(next)
      onChange(next)
    }
    setDrag(null)
  }

  return (
    <>
      <p id="arr-hint" className="hint-bar">
        <Icon name="info" size={16} />
        {t('al.arrange_hint')}
      </p>
      <div ref={grid} className="arr" role="listbox" aria-label={t('al.arrange')} aria-describedby="arr-hint">
        {photos.map((photo, index) => {
          const over = drag?.over === index && drag.from !== index
          return (
            <div
              key={photo.id}
              role="option"
              aria-selected={picked?.index === index}
              aria-label={photo.name}
              tabIndex={index === focus ? 0 : -1}
              draggable
              className={`ph${picked?.index === index || drag?.from === index ? ' lift' : ''}${over ? (drag.from < index ? ' ins ins-r' : ' ins') : ''}`}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                setDrag({ from: index, over: index })
              }}
              onDragOver={(event) => {
                event.preventDefault()
                if (drag && drag.over !== index) setDrag({ ...drag, over: index })
              }}
              onDrop={(event) => onDrop(event, index)}
              onDragEnd={() => setDrag(null)}
              onKeyDown={(event) => onKeyDown(event, index)}
              onFocus={() => setFocus(index)}
            >
              <img src={thumbnailUrl(photo.id, 256)} alt="" loading="lazy" draggable={false} />
              <span className="gr" aria-hidden="true">
                <span title={t('al.grip')}>
                  <Icon name="grip" size={16} />
                </span>
                <em>{index + 1}</em>
              </span>
            </div>
          )
        })}
      </div>
      <div className="srv" role="status" aria-live="assertive">
        {note}
      </div>
    </>
  )
}
