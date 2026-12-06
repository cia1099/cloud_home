const MAX_LAYERS = 3
/** Room around the stack so the rotated layers and the count badge are inside the snapshot the browser takes. */
const PAD = 12
const HOT_SPOT = 18

/**
 * The drag image: up to three stacked 44 px tiles (the first one shows the dragged item's thumbnail) and a count badge
 * when there is more than one item. The browser copies the element at once, so it is removed on the next tick.
 */
export function setDragImage(transfer: DataTransfer, count: number, thumb: Element | null): void {
  const wrap = document.createElement('div')
  wrap.className = 'dg-offscreen'
  wrap.style.padding = `${PAD}px`
  const stack = document.createElement('div')
  stack.className = 'dragimg'
  for (let k = Math.min(count, MAX_LAYERS) - 1; k >= 0; k--) {
    const layer = document.createElement('div')
    layer.className = 'dg-c'
    layer.style.setProperty('--k', String(k))
    if (k === 0 && thumb) {
      const copy = thumb.cloneNode(true) as HTMLElement
      copy.className = 'ico'
      const art = copy.firstElementChild as HTMLElement | null
      if (art) {
        art.style.width = '100%'
        art.style.height = '100%'
      }
      layer.append(copy)
    }
    stack.append(layer)
  }
  if (count > 1) {
    const badge = document.createElement('span')
    badge.className = 'dg-n'
    badge.textContent = String(count)
    stack.append(badge)
  }
  wrap.append(stack)
  document.body.append(wrap)
  transfer.setDragImage(wrap, PAD + HOT_SPOT, PAD + HOT_SPOT)
  window.setTimeout(() => wrap.remove(), 0)
}
