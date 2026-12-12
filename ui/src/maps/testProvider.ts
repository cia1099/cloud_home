import { roadBounds } from './area'
import { rejectionSignal, roadPosition, type MapHandle, type MapOptions, type MapProvider } from './provider'

/** A provider that draws nothing: it records what the controller asks of it, and stands in for Google Maps or AMap. */
export function fakeProvider(options: { failLoad?: boolean } = {}) {
  const rejected = rejectionSignal()
  const log: string[] = []
  const handles: { options: MapOptions; settle: () => void; view: MapOptions['view'] }[] = []
  const provider: MapProvider = {
    id: 'google',
    maxZoom: 18,
    position: roadPosition,
    bounds: roadBounds,
    reverseGeocode: () => Promise.resolve({ title: 'Fake Square', address: '1 Fake Street' }),
    directionsUrl: () => 'https://fake.test/dir',
    onKeyRejected: rejected.listen,
    load: () => {
      log.push('load')
      return options.failLoad ? Promise.reject(new Error('blocked')) : Promise.resolve()
    },
    create: (_element, opts) => {
      log.push(`create:${opts.theme}`)
      const state = { options: opts, settle: () => undefined as void, view: opts.view }
      let listener: () => void = () => undefined
      state.settle = () => listener()
      handles.push(state)
      const handle: MapHandle = {
        getView: () => state.view,
        setView: (v) => {
          state.view = v
        },
        onSettled: (l) => {
          listener = l
        },
        destroy: () => void log.push('destroy'),
      }
      return handle
    },
  }
  return { provider, log, handles, rejectKey: rejected.raise }
}
