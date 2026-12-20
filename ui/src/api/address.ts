import { api } from './client'

/** The box's own address on the home network (R-118); `lan_ips` may be empty. */
export interface BoxAddress {
  hostname: string
  port: number
  lan_ips: string[]
  mdns_name: string
}

export const fetchAddress = (signal?: AbortSignal) => api<BoxAddress>('/system/address', { signal })
