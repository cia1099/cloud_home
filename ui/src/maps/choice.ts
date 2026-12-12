import type { ProviderId } from '../api/maps'
import type { MessageKey } from '../i18n/messages/en'

export const PROVIDER_LABEL: Record<ProviderId, MessageKey> = { google: 'mapset.google', amap: 'mapset.amap' }


/** The Maps setup guide in the project wiki (generated from the same source as the report site's Setup page). */
export const MAPS_GUIDE_URL = 'https://github.com/cia1099/cloud_home/wiki/Setup-Maps'
