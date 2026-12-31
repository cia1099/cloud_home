import { Link, Navigate } from 'react-router'
import { fetchPhotoCount } from '../api/photos'
import { Crumb, Heading, CollectionFrame } from '../collections/CollectionFrame'
import { useLoad } from '../collections/useLoad'
import { Icon, type IconName } from '../components/Icon'
import { useI18n } from '../i18n/useI18n'
import { formatNumber } from '../i18n/locale'
import type { MessageKey } from '../i18n/messages/en'
import { usePhotoStream } from '../photos/usePhotoStream'
import { useBreakpoint } from '../photos/useBreakpoint'
import { Wall } from '../photos/Wall'
import { usePageTitle } from '../shell/usePageTitle'

const LIBRARY = '/photos/library'

/** Favorites and Hidden: the ordinary wall with its own empty state; Hidden says plainly that it is not a lock. */
function MarkedWall({ scope }: { scope: 'favorites' | 'hidden' }) {
  const { t } = useI18n()
  const favorites = scope === 'favorites'
  const stream = usePhotoStream(favorites ? { favorite: true } : { hidden: 'only' })
  const title = t(favorites ? 'nav.favorites' : 'nav.hidden')
  usePageTitle(title)
  return (
    <Wall
      stream={stream}
      scope={scope}
      lead={
        <>
          <Crumb to={LIBRARY} label={t('nav.library')} phoneOnly />
          <h1 className="not-phone">{title}</h1>
        </>
      }
      header={
        <>
          <Heading title={title} phoneOnly />
          {!favorites && (
            <p className="hint-bar warn" role="note">
              <Icon name="alert" size={16} />
              {t('hid.note')}
            </p>
          )}
        </>
      }
      empty={favorites ? { icon: 'heart', title: t('fav.empty_title'), text: t('fav.empty_text') } : { icon: 'eyeOff', title: t('hid.empty_title'), text: t('hid.empty_text') }}
    />
  )
}

export const FavoritesPage = () => <MarkedWall scope="favorites" />
export const HiddenPage = () => <MarkedWall scope="hidden" />

function LibraryRow({ to, icon, label, count }: { to: string; icon: IconName; label: MessageKey; count?: number }) {
  const { t, locale } = useI18n()
  return (
    <Link className="lib-row" to={to}>
      <span className="gi">
        <Icon name={icon} size={18} />
      </span>
      <span className="nm">{t(label)}</span>
      {count !== undefined && <span className="v">{formatNumber(locale, count)}</span>}
      <Icon name="chevR" size={16} className="chev" />
    </Link>
  )
}

function LibraryList() {
  const { t } = useI18n()
  usePageTitle(t('nav.library'))
  const favorites = useLoad((signal) => fetchPhotoCount({ favorite: true }, signal), true)
  const hidden = useLoad((signal) => fetchPhotoCount({ hidden: 'only' }, signal), true)
  const count = (state: typeof favorites.state) => (state.status === 'ready' ? state.data : undefined)
  return (
    <CollectionFrame lead={<h1>{t('nav.library')}</h1>}>
      <div className="lgroup">
        <LibraryRow to={`${LIBRARY}/favorites`} icon="heart" label="nav.favorites" count={count(favorites.state)} />
        <LibraryRow to={`${LIBRARY}/hidden`} icon="eyeOff" label="nav.hidden" count={count(hidden.state)} />
      </div>
      <h2 className="flabel lib-label">{t('lib.cleanup')}</h2>
      <div className="lgroup lgroup-tight">
        <LibraryRow to={`${LIBRARY}/duplicates`} icon="copy" label="nav.duplicates" />
        <LibraryRow to={`${LIBRARY}/largest`} icon="sort" label="nav.largest" />
      </div>
      <div className="lgroup">
        <LibraryRow to="/settings#photos" icon="sliders" label="nav.photo_settings" />
      </div>
    </CollectionFrame>
  )
}

/** The Library list is for phone and tablet; on a desktop the sidebar lists these screens, so it opens Favorites. */
export function LibraryPage() {
  return useBreakpoint() === 'desktop' ? <Navigate to={`${LIBRARY}/favorites`} replace /> : <LibraryList />
}
