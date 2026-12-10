import { useMemo, useState } from 'react'
import { fetchMapPoints, type Gps, type Photo } from '../api/photos'
import { useLoad } from '../collections/useLoad'
import { useBreakpoint } from '../photos/useBreakpoint'
import { useOnline } from '../shell/useOnline'
import type { Placed } from './cluster'
import { PlaceCard } from './PlaceCard'
import { MIN_RADIUS_M, photosWithin, subjectFromGps } from './place'
import { roadPosition, type MapProvider } from './provider'

interface Props {
  photo: Photo
  /** Where the photo was taken. */
  gps: Gps
  /** The chosen provider (Directions); null when none is set up. */
  provider: MapProvider | null
  /** The provider to ask for the address: null while maps are switched off or none is set up. */
  lookup: MapProvider | null
  keyboard: boolean
  /** Moves the lightbox to another photo of the card; absent where that photo may not be part of the view. */
  onJump?: (id: string, day: string) => void
  onClose: () => void
}

/** The place card over the lightbox (design/photos-map-spec.md section 12.6): this photo's place and the photos taken within 100 m of it. */
export function LightboxCard({ photo, gps, provider, lookup, keyboard, onJump, onClose }: Props) {
  const online = useOnline()
  const sheet = useBreakpoint() === 'phone'
  const [expanded, setExpanded] = useState(false)
  const { state } = useLoad((signal) => fetchMapPoints({}, signal))
  const subject = useMemo(() => subjectFromGps(gps), [gps])
  const photos = useMemo<readonly Placed[] | null>(() => {
    if (state.status === 'loading') return null
    const own: Placed = { id: photo.id, taken_at: photo.taken_at, ...subject.road }
    if (state.status === 'error') return [own]
    return photosWithin(
      state.data.map((p) => ({ id: p.id, taken_at: p.taken_at, ...roadPosition(p.gps) })),
      subject.road,
      MIN_RADIUS_M,
    )
  }, [state, photo.id, photo.taken_at, subject])

  const open = (id: string) => {
    onClose()
    if (id !== photo.id) onJump?.(id, photos?.find((p) => p.id === id)?.taken_at.slice(0, 10) ?? '')
  }
  return (
    <PlaceCard
      subject={subject}
      nearby={false}
      photos={photos}
      source={{ id: photo.id, day: photo.taken_at.slice(0, 10), known: photo.place ? { place: photo.place, place_name: photo.place_name } : null }}
      provider={provider}
      lookup={lookup}
      online={online}
      sheet={sheet}
      dark
      expanded={expanded}
      keyboard={keyboard}
      onExpand={() => setExpanded(true)}
      onBack={() => setExpanded(false)}
      onClose={onClose}
      onOpenPhoto={open}
    />
  )
}
