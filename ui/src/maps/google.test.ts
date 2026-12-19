import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./loadScript', () => ({ loadScript: () => Promise.resolve() }))

/** A scripted Google SDK: the maps library arrives late (the first open fetches it over the network), and a map built in a box with no room needs a resize event. */
function scriptedGoogle() {
  const maps: { box: { w: number; h: number }; moves: number; resized: boolean }[] = []
  let arrive: () => void = () => undefined
  const library = new Promise<void>((resolve) => (arrive = resolve))
  class FakeMap {
    state: (typeof maps)[number]
    constructor(element: { clientWidth: number; clientHeight: number }) {
      this.state = { box: { w: element.clientWidth, h: element.clientHeight }, moves: 0, resized: false }
      maps.push(this.state)
    }
    getCenter = () => ({ lat: () => 0, lng: () => 0 })
    getZoom = () => 3
    moveCamera = () => void (this.state.moves += 1)
    addListener = () => undefined
  }
  const observers: (() => void)[] = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        observers.push(callback)
      }
      observe() {}
      disconnect() {}
    },
  )
  ;(window as unknown as { google: unknown }).google = {
    maps: {
      importLibrary: () => library.then(() => ({ Map: FakeMap })),
      event: { trigger: (map: FakeMap) => void (map.state.resized = true) },
    },
  }
  return { maps, arrive, resize: () => observers.forEach((callback) => callback()) }
}

const element = (w: number, h: number) => ({ clientWidth: w, clientHeight: h, replaceChildren: () => undefined })
const asElement = (box: ReturnType<typeof element>) => box as unknown as HTMLElement
const options = { theme: 'light', lang: 'en', view: { lat: 1, lng: 2, zoom: 5 }, interactive: true } as const

/** The SDK handle is cached per page load, so each test starts from a fresh module. */
async function freshProvider() {
  vi.resetModules()
  const { googleProvider } = await import('./google')
  return googleProvider({ id: 'google', api_key: 'k', map_id: null, service_path: null }, 'en')
}

describe('Google map on the first open', () => {
  beforeEach(() => void vi.stubGlobal('window', globalThis))
  afterEach(() => void vi.unstubAllGlobals())

  it('does not build a map for a handle that was destroyed while the maps library was still arriving', async () => {
    const sdk = scriptedGoogle()
    const provider = await freshProvider()
    await provider.load()
    const el = element(800, 600)
    provider.create(asElement(el), options).destroy() // the Map view re-rendered during the slow first load
    const second = provider.create(asElement(el), options)
    sdk.arrive()
    await new Promise((resolve) => setTimeout(resolve))
    expect(sdk.maps).toHaveLength(1) // one map in the box, not a stale one under the live one
    second.destroy()
  })

  it('lays the map out again when its box gets a size after it was built', async () => {
    const sdk = scriptedGoogle()
    const provider = await freshProvider()
    await provider.load()
    const el = element(0, 0) // the split view or sheet has not been laid out yet
    provider.create(asElement(el), options)
    sdk.arrive()
    await new Promise((resolve) => setTimeout(resolve))
    expect(sdk.maps[0].resized).toBe(false)
    el.clientWidth = 800
    el.clientHeight = 600
    sdk.resize()
    expect(sdk.maps[0].resized).toBe(true)
  })
})
