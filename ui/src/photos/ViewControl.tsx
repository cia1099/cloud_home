import type { KeyboardEvent } from 'react'
import type { MessageKey } from '../i18n/messages/en'
import { useI18n } from '../i18n/useI18n'

export type PhotosView = 'date' | 'place' | 'map'

const LABELS: Record<PhotosView, MessageKey> = { date: 'view.date', place: 'view.place', map: 'view.map' }

/** How the same photos are laid out: By Date, By Place, or on the Map (absent when no map provider is configured). A radio group: arrow keys move and select. */
export function ViewControl({ view, map, onChange }: { view: PhotosView; map: boolean; onChange: (view: PhotosView) => void }) {
  const { t } = useI18n()
  const views: PhotosView[] = map ? ['date', 'place', 'map'] : ['date', 'place']
  const move = (event: KeyboardEvent, from: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = views[(from + step + views.length) % views.length]
    onChange(next)
    const group = event.currentTarget.parentElement
    requestAnimationFrame(() => group?.querySelector<HTMLElement>(`[data-view="${next}"]`)?.focus())
  }
  return (
    <div className="seg view-seg" role="radiogroup" aria-label={t('view.label')}>
      {views.map((value, i) => (
        <button key={value} type="button" role="radio" data-view={value} aria-checked={view === value} tabIndex={view === value ? 0 : -1} onClick={() => onChange(value)} onKeyDown={(event) => move(event, i)}>
          {t(LABELS[value])}
        </button>
      ))}
    </div>
  )
}
