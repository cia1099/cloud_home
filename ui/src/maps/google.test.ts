import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MapController } from './controller'

// The script tag's `onload` is all loadScript reports; Google's own `callback` comes later.
vi.mock('./loadScript', () => ({ loadScript: () => Promise.resolve() }))

/** A scripted Google SDK as the real one behaves on a first load: at the script's `onload` there is a `google.maps` but no `importLibrary` yet; the `callback` named in the URL fires later and the maps library arrives after that. */
function scriptedGoogle() {
  const built: unknown[] = []
  class FakeMap {
    constructor(element: unknown) {
      built.push(element)
    }
    getCenter = () => ({ lat: () => 0, lng: () => 0 })
    getZoom = () => 3
    moveCamera = () => undefined
    addListener = () => undefined
  }
  const maps: Record<string, unknown> = {}
  ;(window as unknown as { google: unknown }).google = { maps }
  return {
    built,
    /** Google's bootstrap finished: the callback fires and `importLibrary` exists. */
    ready: () => {
      maps.importLibrary = () => new Promise((resolve) => setTimeout(() => resolve({ Map: FakeMap }), 5))
      ;(window as unknown as Record<string, () => void>).cloudHomeGoogleMapsReady()
    },
  }
}

const element = () => ({ clientWidth: 800, clientHeight: 600, replaceChildren: () => undefined }) as unknown as HTMLElement
const settle = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))

/** The SDK handle is cached per page load, so each test starts from a fresh module. */
async function freshProvider() {
  vi.resetModules()
  const { googleProvider } = await import('./google')
  return googleProvider({ id: 'google', api_key: 'k', map_id: null, service_path: null }, 'en')
}

describe('Google map on the first open', () => {
  beforeEach(() => void vi.stubGlobal('window', globalThis))
  afterEach(() => void vi.unstubAllGlobals())

  it('load() waits for Google\'s callback, not just the script tag, so importLibrary exists when the first map is built', async () => {
    const sdk = scriptedGoogle()
    const provider = await freshProvider()
    let loaded = false
    void provider.load().then(() => (loaded = true))
    await settle()
    expect(loaded).toBe(false)
    sdk.ready()
    await settle()
    expect(loaded).toBe(true)
  })

  it('draws the first map of a controller attached while the SDK is still loading', async () => {
    const sdk = scriptedGoogle()
    const provider = await freshProvider()
    const controller = new MapController(provider, [], 80, null)
    const box = element()
    void controller.attach(box, { theme: 'light', lang: 'en' })
    await settle() // the Map view re-rendered meanwhile; the script is still on its way
    sdk.ready()
    await settle()
    expect(sdk.built).toEqual([box])
    expect(controller.getSnapshot().status).toBe('ready')
    controller.destroy()
  })

  it('does not build a map for a handle that was destroyed while the maps library was still arriving', async () => {
    const sdk = scriptedGoogle()
    const provider = await freshProvider()
    const loading = provider.load()
    sdk.ready()
    await loading
    const box = element()
    provider.create(box, { theme: 'light', lang: 'en', view: { lat: 1, lng: 2, zoom: 5 }, interactive: true }).destroy()
    const second = provider.create(box, { theme: 'light', lang: 'en', view: { lat: 1, lng: 2, zoom: 5 }, interactive: true })
    await settle()
    expect(sdk.built).toHaveLength(1)
    second.destroy()
  })
})
