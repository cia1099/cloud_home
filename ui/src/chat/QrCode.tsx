import { useMemo } from 'react'
import { qrPath } from './model'

/** A QR code drawn as one SVG path in the browser (no network). Always dark on white: scanners need it, also in dark mode. */
export function QrCode({ text, label, dim = false }: { text: string; label: string; dim?: boolean }) {
  const { size, d } = useMemo(() => qrPath(text), [text])
  const view = size + 8 // four modules of quiet zone
  return (
    <svg className={dim ? 'qr dim' : 'qr'} viewBox={`-4 -4 ${view} ${view}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path d={d} />
    </svg>
  )
}
