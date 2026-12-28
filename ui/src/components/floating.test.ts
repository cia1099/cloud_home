import { describe, expect, it } from 'vitest'
import { place, type Box } from './floating'

const view = { width: 1280, height: 800 }
const button = (left: number, top: number, width = 100, height = 34): Box => ({ left, right: left + width, top, bottom: top + height })
const point = (x: number, y: number): Box => ({ left: x, right: x, top: y, bottom: y })

describe('place', () => {
  it('opens below the button, ending where a button on the right ends', () => {
    expect(place(button(1160, 10), 220, 90, view)).toMatchObject({ left: 1040, top: 50, origin: 'top right' })
  })
  it('starts where a button on the left starts', () => {
    expect(place(button(260, 10), 220, 90, view)).toMatchObject({ left: 260, origin: 'top left' })
  })
  it('stays off the window edges', () => {
    expect(place(button(1270, 10, 8), 220, 90, view).left).toBe(1280 - 220 - 12)
    expect(place(button(0, 10, 30), 220, 90, view).left).toBe(12)
  })
  it('flips above a button near the bottom', () => {
    expect(place(button(500, 740), 220, 200, view)).toMatchObject({ top: 740 - 6 - 200, origin: 'bottom left' })
  })
  it('scrolls on the roomier side when neither side fits, without covering the button', () => {
    expect(place(button(600, 300), 220, 900, view)).toMatchObject({ top: 340, maxHeight: 800 - 12 - 340 })
    expect(place(button(600, 500), 220, 900, view)).toMatchObject({ top: 12, maxHeight: 500 - 6 - 12 })
  })
  it('takes the whole window when it is too low to open beside the button', () => {
    expect(place(button(10, 100), 220, 400, { width: 500, height: 240 })).toMatchObject({ top: 12, maxHeight: 216 })
  })
  it('opens at a point, flips at the right and bottom edges, and covers the point when neither side fits', () => {
    expect(place(point(100, 100), 220, 300, view)).toMatchObject({ left: 100, top: 100 })
    expect(place(point(1200, 700), 220, 300, view)).toMatchObject({ left: 980, top: 400 })
    expect(place(point(100, 400), 220, 600, view)).toMatchObject({ top: 800 - 12 - 600, maxHeight: 776 })
  })
})
