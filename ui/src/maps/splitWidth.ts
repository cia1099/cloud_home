// How wide the grid pane may be next to the map (design/photos-map-spec.md section 13.1).
// Under 400 the count, Select All and the five actions of a selection do not fit beside each other.
export const GRID_MIN = 400
const GRID_MAX = 640
export const GRID_DEFAULT = 420
export const KEY_STEP = 16
/** The map pane keeps at least this much, and the grid at most this share of the content. */
const MAP_MIN = 320
const GRID_SHARE = 0.6

/** The widest the grid pane may be in a split view of `total` px. */
export const gridLimit = (total: number): number => Math.max(GRID_MIN, Math.min(GRID_MAX, total * GRID_SHARE, total - MAP_MIN))
export const clampGrid = (width: number, total: number): number => Math.max(GRID_MIN, Math.min(gridLimit(total), Math.round(width)))
