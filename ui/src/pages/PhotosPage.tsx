import { useI18n } from '../i18n/useI18n'
import { usePhotoStream } from '../photos/usePhotoStream'
import { Wall } from '../photos/Wall'

/** Photos mode: every image of the account on one justified, virtualized wall (R-077). */
export function PhotosPage() {
  const { t } = useI18n()
  const stream = usePhotoStream({})
  return <Wall stream={stream} scope="library" lead={<h1>{t('photos.title')}</h1>} empty={{ icon: 'image', title: t('photos.empty.title'), text: t('photos.empty.text') }} upload />
}
