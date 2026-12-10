import { api } from './client'

export type ProviderId = 'google' | 'amap'

/** A map service the box is set up for, with the browser key it hands to the page (public by nature; secrets never arrive here). */
export interface ProviderConfig {
  id: ProviderId
  api_key: string
  /** Google only. */
  map_id: string | null
  /** AMap only: the same-origin path of the server's proxy for AMap web-service calls. */
  service_path: string | null
}

/** The account's saved choice; `unset` lets the server pick (Google Maps, AMap for Simplified Chinese). */
export type ProviderChoice = ProviderId | 'unset'

export interface MapsConfig {
  /** The providers that are configured; empty means the Map view does not exist. */
  providers: ProviderConfig[]
  choice: ProviderChoice
  /** What the UI should use, decided by the server (the choice, else the language's default); null when no provider is configured. */
  effective_provider: ProviderId | null
}

export const fetchMapsConfig = (signal?: AbortSignal) => api<MapsConfig>('/maps/config', { signal })
