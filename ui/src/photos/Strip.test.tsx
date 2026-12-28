// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dayOf, type Photo } from '../api/photos'
import { I18nProvider } from '../i18n/I18nProvider'
import { Strip } from './Strip'
import { bucketSlots, MAX_SLOTS } from './stripSlots'
import { testPhoto } from './testPhoto'

const PER_DAY = 10
const day = (i: number) => new Date(Date.UTC(2026, 0, 1) - i * 86_400_000).toISOString().slice(0, 10)
const days = Array.from({ length: 2000 }, (_, i) => ({ date: day(i), count: PER_DAY }))
const photo = (d: number, i: number) => testPhoto({ id: `p${d}-${i}`, name: `IMG_${d}_${i}.jpg`, taken_at: `${day(d)}T10:00:00Z` })
const loaded = (...which: number[]) => new Map(which.map((d) => [day(d), Array.from({ length: PER_DAY }, (_, i) => photo(d, i))]))
const slotsOf = (byDay: Map<string, Photo[]>) => bucketSlots(days, byDay, dayOf)

const onGo = vi.fn()
const onNeed = vi.fn<(buckets: readonly string[]) => void>()

const strip = (current: Photo, byDay = loaded(3)) => (
  <I18nProvider>
    <Strip slots={slotsOf(byDay)} current={current} size={56} online inert={false} onGo={onGo} onNeed={onNeed} />
  </I18nProvider>
)

beforeEach(() => {
  vi.useFakeTimers()
  onGo.mockClear()
  onNeed.mockClear()
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 640 })
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get: () => 20_000 * 64 })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollWidth')
})

const list = () => screen.getByRole('list', { name: 'Photos in this view' })
/** Where the scroll position puts a slot in the middle of the 640 px strip. */
const middle = (slot: number) => slot * 64 + 28 - 320

describe('Strip', () => {
  it('is centred on the open photo from the start and holds only the slots near the view', () => {
    render(strip(photo(3, 5)))
    expect(list().scrollLeft).toBe(middle(35))
    expect(list().querySelectorAll('.lbs-item').length).toBeLessThanOrEqual(MAX_SLOTS)
    const current = screen.getByRole('button', { current: true })
    expect(current.getAttribute('aria-label')).toBe('IMG_3_5.jpg, December 29, 2025')
    expect(current.tabIndex).toBe(0)
    const item = current.parentElement
    expect([item?.getAttribute('role'), item?.getAttribute('aria-posinset'), item?.getAttribute('aria-setsize')]).toEqual(['listitem', '36', '20000'])
    // One stop for Tab; a photo that is not loaded is neither a button nor read out.
    expect(screen.getAllByRole('button').filter((b) => b.tabIndex === 0)).toHaveLength(1)
    expect(list().querySelector('.lbs-item.off')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('asks for the days in view when the photo opens', () => {
    render(strip(photo(3, 5)))
    expect(onNeed).toHaveBeenLastCalledWith([day(2), day(3), day(4), day(5)])
  })

  it('asks after scrolling stops, not for the days flown past', () => {
    render(strip(photo(3, 5)))
    act(() => void vi.advanceTimersByTime(500))
    onNeed.mockClear()
    for (const at of [5000, 9000, 12_000]) {
      list().scrollLeft = middle(at)
      fireEvent.scroll(list())
      act(() => void vi.advanceTimersByTime(100))
    }
    expect(onNeed).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(100))
    expect(onNeed).toHaveBeenCalledTimes(1)
    expect(onNeed.mock.calls[0][0]).toEqual([day(1198), day(1199), day(1200), day(1201)])
    // Scrolling never changes the photo, and the open one stays in the page for the Tab key.
    expect(onGo).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { current: true }).parentElement?.getAttribute('aria-posinset')).toBe('36')
  })

  it('opens the photo that is clicked, and only centres the open one', () => {
    render(strip(photo(3, 5)))
    fireEvent.click(screen.getByRole('button', { current: true }))
    expect(onGo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'IMG_3_8.jpg, December 29, 2025' }))
    expect(onGo).toHaveBeenCalledWith(photo(3, 8))
  })

  it('keeps the pictures in view still when a photo before them leaves, and when it comes back', () => {
    const view = render(strip(photo(3, 5)))
    list().scrollLeft = middle(33)
    fireEvent.scroll(list())
    const fewer = loaded(3).set(day(0), [photo(0, 0)]) // the day turns out to hold one photo, not ten
    view.rerender(strip(photo(3, 5), fewer))
    expect(list().scrollLeft).toBe(middle(33) - 9 * 64)
    view.rerender(strip(photo(3, 5)))
    expect(list().scrollLeft).toBe(middle(33))
  })

  it('shows a glyph for a photo without a picture, and for one whose picture does not load', () => {
    const byDay = loaded(3)
    byDay.get(day(3))![4] = testPhoto({ id: 'heic', name: 'a.heic', width: null, height: null, taken_at: `${day(3)}T10:00:00Z` })
    render(strip(photo(3, 5), byDay))
    expect(screen.getByRole('button', { name: /^a\.heic/ }).querySelector('img')).toBeNull()
    const other = screen.getByRole('button', { name: /^IMG_3_6\.jpg/ })
    fireEvent.error(other.querySelector('img')!)
    expect(other.querySelector('img')).toBeNull()
    expect(other.querySelector('svg')).not.toBeNull()
  })

  it('centres again when a photo left the view, unless the strip was scrolled away', () => {
    const fewer = () => new Map([[day(3), loaded(3).get(day(3))!.slice(1)]])
    const view = render(strip(photo(3, 5)))
    list().scrollLeft += 5 // a glide that the removal cut short
    view.rerender(strip(photo(3, 5), fewer()))
    expect(list().scrollLeft).toBe(middle(34))

    view.rerender(strip(photo(3, 5)))
    fireEvent.wheel(list(), { deltaY: 200 })
    fireEvent.scroll(list()) // happy-dom does not send it by itself
    const away = list().scrollLeft
    view.rerender(strip(photo(3, 5), fewer()))
    expect(Math.abs(list().scrollLeft - middle(34))).toBeGreaterThan(100)
    expect(Math.abs(list().scrollLeft - away)).toBeLessThanOrEqual(64)
  })
})
