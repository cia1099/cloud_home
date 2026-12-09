import type { ProviderConfig, ProviderId } from '../api/maps'
import type { Locale } from '../i18n/locale'
import type { MessageKey } from '../i18n/messages/en'

export const PROVIDER_LABEL: Record<ProviderId, MessageKey> = { google: 'mapset.google', amap: 'mapset.amap' }

/**
 * The provider to use: the person's choice if it is configured, else Google Maps, except that Simplified Chinese
 * defaults to AMap; null when none is configured (design/photos-map-spec.md section 11, item 4).
 */
export function chooseProvider(configured: readonly ProviderConfig[], choice: ProviderId | null, locale: Locale): ProviderConfig | null {
  const find = (id: ProviderId) => configured.find((c) => c.id === id)
  return (choice && find(choice)) || (locale === 'zh-Hans' && find('amap')) || find('google') || configured[0] || null
}
