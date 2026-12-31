import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { setMapsProvider } from '../api/collections'
import { fetchMapsConfig, type MapsConfig, type ProviderConfig, type ProviderId } from '../api/maps'
import type { Locale } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { amapProvider } from './amap'
import { googleProvider } from './google'
import type { MapProvider } from './provider'

const ENABLED_KEY = 'maps.enabled'

// The map switch is kept per device (localStorage). The provider choice is per account, on the server.
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const notify = () => listeners.forEach((listener) => listener())

/** The server's answer depends on the language (`effective_provider`), so it is kept for the current one only. */
let loaded: { locale: Locale; config: MapsConfig } | null = null
/** Counts the sign-outs: an answer asked for before the last one is the old account's and is not kept. */
let signOuts = 0

/** The provider choice is the account's: forgotten when the session ends. */
export function forgetMapsConfig(): void {
  signOuts++
  loaded = null
}

/** Asks the box, and keeps the answer if the session is still the one that asked. */
function load(locale: Locale): Promise<void> {
  const asked = signOuts
  return fetchMapsConfig().then((config) => {
    if (asked !== signOuts) return
    loaded = { locale, config }
    notify()
  })
}

export interface Maps {
  /** The providers are known (false while `GET /maps/config` is on its way). */
  ready: boolean
  /** At least one provider is configured: without one the Map view does not exist. */
  available: boolean
  /** The configured providers, in the server's order. */
  providers: readonly ProviderId[]
  /** The provider the server says to use (the account's choice, else its default); null when none is configured. */
  provider: MapProvider | null
  /** The person turned the map on (nothing is loaded from a provider before). */
  enabled: boolean
  setEnabled: (on: boolean) => void
  /** Saves the choice on the account; resolves false when it could not be saved. */
  choose: (id: ProviderId) => Promise<boolean>
}

/** The box's map providers, the account's provider choice and this device's map switch. The provider's SDK is not touched here. */
export function useMaps(): Maps {
  const { locale } = useI18n()
  const [, rerender] = useState(0)
  useEffect(() => subscribe(() => rerender((n) => n + 1)), [])
  useEffect(() => {
    if (loaded?.locale === locale) return
    load(locale).catch(() => undefined) // not reachable now: no Map view until the next visit
  }, [locale])

  const config = loaded?.locale === locale ? loaded.config : null
  const enabled = useSyncExternalStore(subscribe, () => localStorage.getItem(ENABLED_KEY) === '1')
  const effective = config?.providers.find((c) => c.id === config.effective_provider) ?? null
  // Every fetch of the config (each screen asks on first use) yields new objects: only a real change of provider or key builds a new provider, which would re-create the open map.
  const identity = effective ? JSON.stringify(effective) : null
  const provider = useMemo(() => {
    const settings = identity ? (JSON.parse(identity) as ProviderConfig) : null
    return settings ? (settings.id === 'google' ? googleProvider(settings, locale) : amapProvider(settings)) : null
  }, [identity, locale])
  const setEnabled = useCallback((on: boolean) => {
    if (on) localStorage.setItem(ENABLED_KEY, '1')
    else localStorage.removeItem(ENABLED_KEY)
    notify()
  }, [])
  const choose = useCallback(
    (id: ProviderId) =>
      setMapsProvider(id)
        .then(() => load(locale))
        .then(
          () => true,
          () => false,
        ),
    [locale],
  )
  return { ready: config !== null, available: !!config && config.providers.length > 0, providers: config?.providers.map((c) => c.id) ?? [], provider, enabled, setEnabled, choose }
}
