import { useId, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { useCoarse } from '../files/useCoarse'
import { useI18n } from '../i18n/useI18n'
import { PROVIDER_LABEL } from './choice'
import { directionsHref } from './directions'
import type { LatLng } from './mercator'
import type { MapProvider } from './provider'

/**
 * A plain link and the sentence that says where it goes. Nothing is requested, opened or located before the person
 * clicks it (no prefetch, no script, no geolocation); the start is left out so the provider uses where they are.
 */
export function Directions({ provider, wgs, name, extra }: { provider: MapProvider | null; wgs: LatLng; name: string; extra?: ReactNode }) {
  const { t } = useI18n()
  const note = useId()
  const href = directionsHref(provider, wgs, name, useCoarse())
  if (!href) return extra ? <div className="pc-acts">{extra}</div> : null
  return (
    <>
      <div className="pc-acts">
      <a className="btn pri pc-dir" href={href} target="_blank" rel="noopener noreferrer" aria-describedby={note}>
        <Icon name="route" size={18} />
        {t('card.directions')}
        <Icon name="external" size={14} />
      </a>
      {extra}
      </div>
      <p className="pc-note" id={note}>
        {provider ? t('card.dir_provider', { provider: t(PROVIDER_LABEL[provider.id]) }) : t('card.dir_geo')}
      </p>
    </>
  )
}
