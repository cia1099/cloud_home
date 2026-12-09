import { useState } from 'react'
import { usePreference } from '../files/prefs'
import { useI18n } from '../i18n/useI18n'
import { MapScreen } from '../maps/MapScreen'
import { useMaps } from '../maps/useMaps'
import { usePhotoStream } from '../photos/usePhotoStream'
import { ViewControl, type PhotosView } from '../photos/ViewControl'
import { Wall } from '../photos/Wall'

type Grid = Exclude<PhotosView, 'map'>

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
  // By Date or By Place is remembered on this device; the Map is not, so no map provider is contacted unasked.
  const [grid, setGrid] = usePreference<Grid>('photos.view', 'date', (raw) => (raw === 'date' || raw === 'place' ? raw : undefined))
  const [mapOn, setMapOn] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(null)
  const view: PhotosView = mapOn && maps.available ? 'map' : grid

  const change = (next: PhotosView) => {
    setFocusId(null)
    setMapOn(next === 'map')
    if (next !== 'map') setGrid(next)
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
        setMapOn(true)
      }}
    />
  )
}
