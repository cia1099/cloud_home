import { useState } from 'react'
import { Link } from 'react-router'
import { Dialog } from '../components/Dialog'
import { Fact, Facts } from '../components/Facts'
import { useI18n } from '../i18n/useI18n'
import { fileLine } from '../upload/model'
import { Group } from '../upload/UploadDetails'
import { useUploadStore } from '../upload/useUpload'

/** What an import brought in and what it left out (design/import-spec.md section 3.6). */
export function ImportSummary({ id, onClose }: { id: string; onClose: () => void }) {
  const { t, tn } = useI18n()
  const store = useUploadStore()
  const [summary] = useState(() => store.summary(id))
  if (!summary) return null
  const failed = [
    ...summary.failed.map((f) => fileLine(f.path, t(f.error ?? 'error.UNKNOWN'))),
    // Not `fileLine`: an album name may hold a slash.
    ...summary.albumsFailed.map((f) => ({ folder: '', name: f.name === null ? t('nav.favorites') : t('gp.sum.album_failed', { name: f.name }), note: t(f.error ?? 'error.UNKNOWN') })),
  ]
  const names = (paths: string[]) => paths.map((path) => fileLine(path))
  const videos = (
    <>
      {t('gp.videos.sub')}{' '}
      {summary.folderId && (
        <Link to={`/files/${encodeURIComponent(summary.folderId)}`} onClick={onClose}>
          {t('st.show_in_drive')}
        </Link>
      )}
    </>
  )
  return (
    <Dialog title={t('gp.sum.title')} onClose={onClose}>
      <div className="body">
        <Facts>
          {failed.length > 0 && <Group title={t('gp.sum.failed')} lines={failed} open />}
          <Fact label={t('gp.photos')} value={summary.photos} />
          {summary.videos > 0 && <Fact label={t('gp.videos')} value={summary.videos} sub={videos} />}
          {summary.albums > 0 && <Fact label={t('gp.albums')} value={summary.albums} sub={summary.albumsExisting > 0 ? tn('gp.albums.exist', summary.albumsExisting) : undefined} />}
          {summary.favorites > 0 && <Fact label={t('gp.favorites')} value={summary.favorites} />}
          {summary.there > 0 && <Fact label={t('gp.there')} value={summary.there} sub={t('gp.there.sub')} />}
          {summary.withoutData.length > 0 && <Group title={t('gp.sum.nojson')} why={t('gp.sum.nojson.sub')} lines={names(summary.withoutData)} />}
          {summary.trashed > 0 && <Fact label={t('gp.sum.trash')} value={summary.trashed} sub={t('gp.sum.left_out')} />}
          {summary.other.length > 0 && <Group title={t('gp.sum.other')} why={t('gp.sum.left_out')} lines={names(summary.other)} />}
        </Facts>
        {summary.descriptions > 0 && <p className="fine">{tn('gp.sum.desc', summary.descriptions)}</p>}
      </div>
      <div className="row-end">
        {failed.length > 0 && (
          <button
            type="button"
            className="btn plain"
            onClick={() => {
              store.again(id, 'failed')
              onClose()
            }}
          >
            {t('upload.retry_failed')}
          </button>
        )}
        <button ref={(el) => el?.setAttribute('autofocus', '')} type="button" className="btn primary" onClick={onClose}>
          {t('share.done')}
        </button>
      </div>
    </Dialog>
  )
}
