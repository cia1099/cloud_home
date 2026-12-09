import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { fetchMapsConfig, type ProviderConfig, type ProviderId } from '../api/maps'
import { useI18n } from '../i18n/useI18n'
import { amapProvider } from './amap'
import { chooseProvider } from './choice'
import { googleProvider } from './google'
import type { MapProvider } from './provider'

const ENABLED_KEY = 'maps.enabled'
const PROVIDER_KEY = 'maps.provider'

// The map switch and the provider choice are kept per device (localStorage). The design wants them per account
// (backend gap: no such setting exists yet), so another device asks again.
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const write = (key: string, value: string | null) => {
  if (value === null) localStorage.removeItem(key)
  else localStorage.setItem(key, value)
  listeners.forEach((listener) => listener())
}

let configured: ProviderConfig[] | null = null

export interface Maps {
  /** The providers are known (false while `GET /maps/config` is on its way). */
  ready: boolean
  /** At least one provider is configured: without one the Map view does not exist. */
  available: boolean
  /** The configured providers, in the server's order. */
  providers: readonly ProviderId[]
  /** The provider the map would use, once the person turned the map on. */
  provider: MapProvider | null
  /** The person turned the map on (nothing is loaded from a provider before). */
  enabled: boolean
  setEnabled: (on: boolean) => void
  choose: (id: ProviderId) => void
}

/** The box's map providers and this device's map preferences. The provider's SDK is not touched here. */
export function useMaps(): Maps {
  const { locale } = useI18n()
  const [list, setList] = useState(configured)
  useEffect(() => {
    if (configured) return
    let alive = true
    fetchMapsConfig().then(
      (providers) => {
        configured = providers
        if (alive) setList(providers)
      },
      () => undefined, // not reachable now: no Map view until the next visit
    )
    return () => {
      alive = false
    }
  }, [])

  const enabled = useSyncExternalStore(subscribe, () => localStorage.getItem(ENABLED_KEY) === '1')
  const stored = useSyncExternalStore(subscribe, () => localStorage.getItem(PROVIDER_KEY))
  const choice = stored === 'google' || stored === 'amap' ? stored : null
  const config = list ? chooseProvider(list, choice, locale) : null
  const provider = useMemo(() => (config ? (config.id === 'google' ? googleProvider(config, locale) : amapProvider(config)) : null), [config, locale])
  const setEnabled = useCallback((on: boolean) => write(ENABLED_KEY, on ? '1' : null), [])
  const choose = useCallback((id: ProviderId) => write(PROVIDER_KEY, id), [])
  return { ready: list !== null, available: !!list && list.length > 0, providers: list?.map((c) => c.id) ?? [], provider, enabled, setEnabled, choose }
}
