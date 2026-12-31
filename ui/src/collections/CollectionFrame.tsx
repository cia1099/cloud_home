import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icon'

/** The toolbar and scrolling body shared by the collection screens that are not a photo wall (Albums, Explore, Library, Cleanup). */
export function CollectionFrame({ lead, actions, centerState = false, children }: { lead: ReactNode; actions?: ReactNode; /** A state stands in the middle of the space under the toolbar. */ centerState?: boolean; children: ReactNode }) {
  return (
    <div className="fpage photos">
      <div className="bar">
        {lead}
        <span className="grow" />
        {actions}
      </div>
      <div className="pbody">
        <div className="cpage">
          <div className={centerState ? 'cwrap center-state' : 'cwrap'}>{children}</div>
        </div>
      </div>
    </div>
  )
}

/** The text back button of a detail page: a chevron and the parent's title (design/collections-spec.md section 1). */
export function Crumb({ to, label, phoneOnly = false }: { to: string; label: string; phoneOnly?: boolean }) {
  return (
    <Link className={phoneOnly ? 'crumb phone-only' : 'crumb'} to={to}>
      <Icon name="chevL" size={20} />
      {label}
    </Link>
  )
}

/** A page title with an optional second line, as the header block of a detail page. */
export function Heading({ title, text, phoneOnly = false }: { title: string; text?: string; phoneOnly?: boolean }) {
  return (
    <header className={phoneOnly ? 'dhead phone-only' : 'dhead'}>
      <h1>{title}</h1>
      {text && <p>{text}</p>}
    </header>
  )
}
