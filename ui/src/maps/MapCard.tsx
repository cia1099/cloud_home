import type { ReactNode } from 'react'
import { Icon, type IconName } from '../components/Icon'

/** A centred card over the map picture: first turn-on, empty library, provider failure. */
export function MapCard({ icon, tone, title, children }: { icon: IconName; tone?: 'warn'; title: string; children: ReactNode }) {
  return (
    <div className="mp-card">
      <div className="mp-cc">
        <span className={tone ? `mp-tile ${tone}` : 'mp-tile'} aria-hidden="true">
          <Icon name={icon} size={30} />
        </span>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  )
}
