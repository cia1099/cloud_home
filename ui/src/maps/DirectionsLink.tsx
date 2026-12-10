import { useId, type ReactNode } from 'react'
import { Icon } from '../components/Icon'
import { useCoarse } from '../files/useCoarse'
import { useI18n } from '../i18n/useI18n'
import { PROVIDER_LABEL } from './choice'
import { directionsLinks, isApple } from './directions'
import type { LatLng } from './mercator'
import type { MapProvider } from './provider'

/**
 * Plain links and the sentence that says where the first one goes. Nothing is requested, opened or located before the
 * person clicks one (no prefetch, no script, no geolocation); the start is left out so the service uses where they are.
 * On Apple devices a second button opens Apple Maps (the only one when no provider is set up).
 */
export function Directions({ provider, wgs, name, extra, compact }: { provider: MapProvider | null; wgs: LatLng; name: string; extra?: ReactNode; /** The caption is read out but not drawn (the phone's sheet below its full snap). */ compact?: boolean }) {
  const { t } = useI18n()
  const note = useId()
  const links = directionsLinks(provider, wgs, name, useCoarse(), isApple(navigator.userAgent))
  if (links.length === 0) return extra ? <div className="pc-acts">{extra}</div> : null
  const first = links[0]?.kind
  const where = first === 'provider' && provider ? t(PROVIDER_LABEL[provider.id]) : first === 'apple' ? t('mapset.apple') : null
  return (
    <>
      <div className={compact ? 'pc-acts compact' : 'pc-acts'}>
        {links.map(({ kind, href }, i) => (
          <a
            key={kind}
            className={i === 0 ? 'btn pri pc-dir' : 'btn pc-dir pc-dir2'}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-describedby={i === 0 ? note : undefined}
          >
            <Icon name="route" size={18} />
            {i === 0 ? t('card.directions') : t('mapset.apple')}
            <Icon name="external" size={14} />
          </a>
        ))}
        {extra}
      </div>
      <p className={compact ? 'pc-note sr-only' : 'pc-note'} id={note}>
        {where ? t('card.dir_provider', { provider: where }) : t('card.dir_geo')}
      </p>
    </>
  )
}
