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

/** `GET /maps/config`: the providers that are configured; empty means the Map view does not exist. */
export const fetchMapsConfig = (signal?: AbortSignal) => api<{ providers: ProviderConfig[] }>('/maps/config', { signal }).then((r) => r.providers)
