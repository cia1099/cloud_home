import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { fetchExplore, type Explore } from '../api/collections'
import { thumbnailUrl } from '../api/files'
import { CollectionFrame } from '../collections/CollectionFrame'
import { exploreFolderPath, explorePath } from '../collections/explore'
import { useLoad } from '../collections/useLoad'
import { Icon } from '../components/Icon'
import { LoadError, StateView } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { useBreakpoint } from '../photos/useBreakpoint'
import { usePageTitle } from '../shell/usePageTitle'

/** How many tiles a section shows before "See All" on a desktop or tablet (a phone scrolls a rail instead). */
const COLLAPSED = 6

function Tile({ to, cover, label, count }: { to: string; cover: string; label: string; count: number }) {
  const { tn } = useI18n()
  return (
    <Link className="xt" to={to} style={{ backgroundImage: `url(${thumbnailUrl(cover, 512)})` }}>
      <span className="tx">
        <b>{label}</b>
        <span>{tn('photos.count', count)}</span>
      </span>
    </Link>
  )
}

function Section({ title, className = 'xgrid', total, children, note }: { title: string; className?: string; total: number; children: (limit: number) => ReactNode; note?: string }) {
  const { t } = useI18n()
  const phone = useBreakpoint() === 'phone'
  const [all, setAll] = useState(false)
  const limited = !phone && className !== 'xgrid cat' && total > COLLAPSED
  return (
    <section className="sec" aria-label={title}>
      <div className="sec-h">
        <h2>{title}</h2>
        <span className="gap" />
        {limited && (
          <button type="button" className="btn text" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {t(all ? 'ex.show_less' : 'ex.see_all')}
          </button>
        )}
      </div>
      <div className={className}>{children(limited && !all ? COLLAPSED : total)}</div>
      {note && <p className="note">{note}</p>}
    </section>
  )
}

function ExploreSkeleton() {
  const { t } = useI18n()
  return (
    <div role="status" aria-busy="true" aria-label={t('ex.loading')}>
      {['cat', '', ''].map((kind, s) => (
        <section key={s} className="sec">
          <div className="sk-title" />
          <div className={kind ? 'xgrid cat' : 'xgrid'}>
            {Array.from({ length: kind ? 4 : 6 }, (_, i) => (
              <div key={i} className="sk-tile" />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function ExploreBody({ explore }: { explore: Explore }) {
  const { t } = useI18n()
  const folders = explore.folders.filter((folder) => folder.folder_id !== null)
  return (
    <>
      {explore.pending > 0 && (
        <p className="hint-bar" role="status">
          <Icon name="info" size={16} />
          {t('ex.scanning')}
        </p>
      )}
      {explore.categories.length > 0 && (
        <Section title={t('ex.categories')} className="xgrid cat" total={explore.categories.length}>
          {(limit) => explore.categories.slice(0, limit).map((c) => <Tile key={c.name} to={explorePath('category', c.name)} cover={c.cover_file_id} label={t(`cat.${c.name}`)} count={c.count} />)}
        </Section>
      )}
      {explore.places.length > 0 && (
        <Section title={t('ex.places')} total={explore.places.length} note={t('ex.places_note')}>
          {(limit) => explore.places.slice(0, limit).map((p) => <Tile key={p.name} to={explorePath('place', p.name)} cover={p.cover_file_id} label={p.name} count={p.count} />)}
        </Section>
      )}
      {explore.cameras.length > 0 && (
        <Section title={t('ex.cameras')} total={explore.cameras.length}>
          {(limit) => explore.cameras.slice(0, limit).map((c) => <Tile key={c.name} to={explorePath('camera', c.name)} cover={c.cover_file_id} label={c.name} count={c.count} />)}
        </Section>
      )}
      {folders.length > 0 && (
        <Section title={t('ex.folders')} className="xlist" total={folders.length}>
          {(limit) =>
            folders.slice(0, limit).map((f) => (
              <FolderRow key={f.folder_id} to={exploreFolderPath(f.path)} cover={f.cover_file_id} path={f.path} count={f.count} />
            ))
          }
        </Section>
      )}
    </>
  )
}

function FolderRow({ to, cover, path, count }: { to: string; cover: string; path: string; count: number }) {
  const { tn } = useI18n()
  const parts = path.split('/')
  const name = parts[parts.length - 1]
  return (
    <Link className="xrow" to={to}>
      <span className="th" style={{ backgroundImage: `url(${thumbnailUrl(cover, 128)})` }} aria-hidden="true" />
      <span className="nm">
        {name}
        {parts.length > 1 && <small>{path}</small>}
      </span>
      <span className="c">{tn('photos.count', count)}</span>
      <Icon name="chevR" size={16} className="chev" />
    </Link>
  )
}

/** Explore: categories, places, cameras and folders worked out from the photos, each a shortcut into a filtered wall (R-078). */
export function ExplorePage() {
  const { t } = useI18n()
  usePageTitle(t('nav.explore'))
  const { state, reload } = useLoad(fetchExplore, true)
  let body: ReactNode
  if (state.status === 'loading') body = <ExploreSkeleton />
  else if (state.status === 'error') body = <LoadError error={state.error} onRetry={reload} />
  else if (state.data.categories.length + state.data.places.length + state.data.cameras.length + state.data.folders.length === 0) {
    body = <StateView icon="compass" title={t('ex.empty_title')} text={t('ex.empty_text')} />
  } else body = <ExploreBody explore={state.data} />
  return <CollectionFrame lead={<h1>{t('nav.explore')}</h1>}>{body}</CollectionFrame>
}
