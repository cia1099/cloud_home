import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { useI18n } from '../i18n/useI18n'
import { clampGrid, GRID_DEFAULT, GRID_MIN, gridLimit, KEY_STEP } from './splitWidth'

/** The 1 px line between the map and the grid, with a 13 px hit area (design/photos-map-spec.md section 13.1). The grid is at the end side. */
export function SplitDivider({ width, total, onChange, onCommit }: { width: number; total: number; onChange: (width: number) => void; onCommit: (width: number) => void }) {
  const { t } = useI18n()
  const drag = useRef<{ x: number; width: number; rtl: boolean } | null>(null)
  const max = gridLimit(total)

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    onChange(clampGrid(d.width + (d.rtl ? 1 : -1) * (event.clientX - d.x), total))
  }
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const toGrid = event.key === 'ArrowLeft' ? (rtl ? -1 : 1) : event.key === 'ArrowRight' ? (rtl ? 1 : -1) : 0
    const next = toGrid !== 0 ? width + toGrid * KEY_STEP : event.key === 'Home' ? max : event.key === 'End' ? GRID_MIN : event.key === 'Enter' ? GRID_DEFAULT : null
    if (next === null) return
    event.preventDefault()
    onCommit(clampGrid(next, total))
  }
  return (
    <div
      className="sp-div"
      role="separator"
      aria-orientation="vertical"
      aria-label={t('split.divider')}
      aria-valuenow={Math.round(width)}
      aria-valuemin={GRID_MIN}
      aria-valuemax={Math.round(max)}
      tabIndex={0}
      onKeyDown={key}
      onDoubleClick={() => onCommit(GRID_DEFAULT)}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, width, rtl: getComputedStyle(event.currentTarget).direction === 'rtl' }
      }}
      onPointerMove={move}
      onPointerUp={(event) => {
        if (!drag.current) return
        move(event)
        drag.current = null
        onCommit(width)
      }}
      onPointerCancel={() => (drag.current = null)}
    />
  )
}
