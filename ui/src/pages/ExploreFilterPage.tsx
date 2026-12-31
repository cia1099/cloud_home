import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { fetchExplore } from '../api/collections'
import { fetchPhotoCount, type PhotoFilter } from '../api/photos'
import { albumPath } from '../collections/paths'
import { Crumb } from '../collections/CollectionFrame'
import { exploreFilter, isExploreKind, type ExploreKind } from '../collections/explore'
import { EMPTY_DRAFT, type Draft } from '../collections/smart'
import { SmartAlbumDialog } from '../collections/SmartAlbumDialog'
import { useLoad } from '../collections/useLoad'
import { Icon } from '../components/Icon'
import { LoadError } from '../components/StateView'
import { useI18n } from '../i18n/useI18n'
import { useOnline } from '../shell/useOnline'
import { usePhotoStream } from '../photos/usePhotoStream'
import { Wall } from '../photos/Wall'
import { usePageTitle } from '../shell/usePageTitle'

const EXPLORE = '/photos/explore'

function draftFor(kind: ExploreKind, name: string, filter: PhotoFilter, title: string): Draft {
  const draft = { ...EMPTY_DRAFT, name: title }
  if (kind === 'category') draft.category = name
  else if (kind === 'place') draft.place = name
  else if (kind === 'camera') draft.camera = name
  else draft.folder = filter.folder ?? ''
  return draft
}

function FilterWall({ kind, name, filter }: { kind: ExploreKind; name: string; filter: PhotoFilter }) {
  const { t, tn } = useI18n()
  const online = useOnline()
  const navigate = useNavigate()
  const stream = usePhotoStream(filter)
  const count = useLoad((signal) => fetchPhotoCount(filter, signal), true)
  const [saving, setSaving] = useState(false)
  const parts = name.split('/')
  const { category } = filter
  const title = category ? t(`cat.${category}`) : kind === 'folder' ? parts[parts.length - 1] : name
  const hint = category ? t(`cat.hint.${category}`) : kind === 'folder' ? name : ''
  usePageTitle(title)
  const countText = count.state.status === 'ready' ? tn('photos.count', count.state.data) : ''
  return (
    <>
      <Wall
        stream={stream}
        scope="filtered"
        lead={<Crumb to={EXPLORE} label={t('nav.explore')} />}
        header={
          <header className="dhead dhead-fixed">
            <h1>{title}</h1>
            <p>{[hint, countText].filter(Boolean).join(' · ')}</p>
            <div className="row">
              <button type="button" className="btn tint" disabled={!online} onClick={() => setSaving(true)}>
                <Icon name="sliders" size={16} />
                {t('ex.save_smart')}
              </button>
            </div>
          </header>
        }
        empty={{ icon: 'image', title: t('coll.empty_title'), text: hint }}
      />
      {saving && <SmartAlbumDialog initial={draftFor(kind, name, filter, title)} onClose={() => setSaving(false)} onSaved={(album) => void navigate(albumPath(album.id))} />}
    </>
  )
}

/** A folder is named by its path in the URL; the filter needs its id, which Explore knows. */
function FolderFilter({ path }: { path: string }) {
  const { state, reload } = useLoad(fetchExplore)
  if (state.status === 'error') return <LoadError error={state.error} onRetry={reload} />
  if (state.status === 'loading') return null
  const folderId = state.data.folders.find((f) => f.path === path)?.folder_id ?? null
  const filter = exploreFilter('folder', path, folderId)
  return filter ? <FilterWall kind="folder" name={path} filter={filter} /> : <Navigate to={EXPLORE} replace />
}

/** `/photos/explore/:kind/:name`: one category, place, camera or folder as a wall, with "Save as Smart Album". */
export function ExploreFilterPage() {
  const { kind, name = '' } = useParams()
  if (!isExploreKind(kind)) return <Navigate to={EXPLORE} replace />
  if (kind === 'folder') return <FolderFilter key={name} path={name} />
  const filter = exploreFilter(kind, name, null)
  return filter ? <FilterWall key={`${kind}/${name}`} kind={kind} name={name} filter={filter} /> : <Navigate to={EXPLORE} replace />
}
