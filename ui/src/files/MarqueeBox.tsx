import type { Box } from './marquee'

/** The selection rectangle (R-098), in scroll-content coordinates of a positioned parent; it fades out after release. */
export function MarqueeBox({ box, fading }: { box: Box | null; fading: boolean }) {
  if (!box) return null
  return <div className={fading ? 'marquee out' : 'marquee'} aria-hidden="true" style={{ left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top }} />
}
