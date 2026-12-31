import { useState } from 'react'
import { usePreference } from '../files/prefs'
import { useI18n } from '../i18n/useI18n'
import { MapScreen } from '../maps/MapScreen'
import { useMaps } from '../maps/useMaps'
import { usePhotoStream } from '../photos/usePhotoStream'
import { ViewControl, type PhotosView } from '../photos/ViewControl'
import { Wall } from '../photos/Wall'
import { usePageTitle } from '../shell/usePageTitle'

/** One layout of the library: its stream is read when it mounts, so By Place is a mount of its own. */
function Library({ view, onView, mapAvailable, focusId, onOpenMap }: { view: PhotosView; onView: (view: PhotosView) => void; mapAvailable: boolean; focusId: string | null; onOpenMap: (id: string) => void }) {
  const { t } = useI18n()
  const control = <ViewControl view={view} map={mapAvailable} onChange={onView} />
  const stream = usePhotoStream({}, view === 'place' ? 'place' : 'date')
  return (
    <Wall
      stream={stream}
      scope="library"
      lead={<h1>{t('photos.title')}</h1>}
      extra={control}
      header={<div className="view-row">{control}</div>}
      empty={{ icon: 'image', title: t('photos.empty.title'), text: t('photos.empty.text') }}
      upload
      onOpenMap={(photo) => onOpenMap(photo.id)}
      map={
        view === 'map'
          ? (api) => <MapScreen api={api} focusId={focusId} onLeave={() => onView('date')} onBrowsePlace={() => onView('place')} />
          : undefined
      }
    />
  )
}

/** Photos mode: every image of the account on one justified, virtualized wall (R-077), by date, by place (R-099), or on a map. */
export function PhotosPage() {
  const maps = useMaps()
  const { t } = useI18n()
  usePageTitle(t('photos.title'))
  // The layout is remembered on this device, the Map included (it still asks before it contacts a provider the first time).
  // A remembered Map on a box without a map provider opens By Date.
  const [chosen, setChosen] = usePreference<PhotosView>('photos.view', 'date', (raw) => (raw === 'date' || raw === 'place' || raw === 'map' ? raw : undefined))
  const [focusId, setFocusId] = useState<string | null>(null)
  const view: PhotosView = chosen === 'map' && !maps.available ? 'date' : chosen

  const change = (next: PhotosView) => {
    setFocusId(null)
    setChosen(next)
  }
  return (
    <Library
      key={view === 'place' ? 'place' : 'date'}
      view={view}
      onView={change}
      mapAvailable={maps.available}
      focusId={focusId}
      onOpenMap={(id) => {
        setFocusId(id)
        setChosen('map')
      }}
    />
  )
}
