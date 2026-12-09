// Geometry of the timeline scrubber (design/photos-spec.md section 5).
import type { Zoom } from './layout'

const INSET = 4
const MIN_LABEL_GAP = 22
const MIN_DOT_GAP = 9

/** Where a position of the stream sits on the rail: `min(1, y / (total - viewport)) * (rail - 8) + 4`. */
export function markPosition(y: number, total: number, viewport: number, rail: number): number {
  return Math.min(1, y / Math.max(1, total - viewport)) * (rail - 2 * INSET) + INSET
}

/** The scroll fraction (0 to 1) a pointer at `y` px from the top of the rail stands for. */
export function fractionAt(y: number, rail: number): number {
  return Math.min(1, Math.max(0, (y - INSET) / Math.max(1, rail - 2 * INSET)))
}

export interface Marks {
  /** A year label at the first group of each year. */
  labels: { text: string; pos: number }[]
  /** A dot at the first group of each month (none at the Years zoom). */
  dots: number[]
}

/** By Place: one stop per country at its band, labelled with the region code; the last stop has no label (design/photos-map-spec.md section 2). */
export function placeMarks(bands: readonly { code: string; y: number }[], total: number, viewport: number, rail: number): Marks {
  const labels: Marks['labels'] = []
  bands.forEach((band, i) => {
    const pos = markPosition(band.y, total, viewport, rail)
    if (i < bands.length - 1 && (labels.length === 0 || pos - labels[labels.length - 1].pos >= MIN_LABEL_GAP)) labels.push({ text: band.code, pos })
  })
  return { labels, dots: bands.map((band) => markPosition(band.y, total, viewport, rail)) }
}

/** Year labels and month dots for the groups (newest first); marks that would sit too close to the previous one are left out. */
export function scrubMarks(groups: readonly { date: string; y: number }[], total: number, viewport: number, rail: number, zoom: Zoom): Marks {
  const labels: Marks['labels'] = []
  const dots: number[] = []
  let year = ''
  let month = ''
  for (const group of groups) {
    const pos = markPosition(group.y, total, viewport, rail)
    if (group.date.slice(0, 4) !== year) {
      year = group.date.slice(0, 4)
      month = group.date.slice(0, 7)
      if (labels.length === 0 || pos - labels[labels.length - 1].pos >= MIN_LABEL_GAP) labels.push({ text: year, pos })
    } else if (zoom !== 'years' && group.date.slice(0, 7) !== month) {
      month = group.date.slice(0, 7)
      if (dots.length === 0 || pos - dots[dots.length - 1] >= MIN_DOT_GAP) dots.push(pos)
    }
  }
  return { labels, dots }
}
