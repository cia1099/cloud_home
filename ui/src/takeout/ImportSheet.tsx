import { useEffect, useRef, useState, type ReactNode } from 'react'
import { getPhotosSettings, listAlbums } from '../api/collections'
import { errorKey } from '../api/errors'
import { listFolder } from '../api/files'
import { getUsage } from '../api/usage'
import { useLoad } from '../collections/useLoad'
import { Dialog } from '../components/Dialog'
import { Fact, Facts } from '../components/Facts'
import { Icon } from '../components/Icon'
import { joinSentences } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { scanPhotos } from '../upload/scanPhotos'
import type { Offer } from '../upload/store'
import { useUploadStore, useUploads } from '../upload/useUpload'
import { analyse } from './library'
import { planImport } from './plan'

/** How often the count of data files read is shown. */
const PROGRESS_MS = 200

/** After a dialog that was opened by a drop, whose opener is gone, the focus goes to the page. */
const focusPage = () =>
  window.setTimeout(() => {
    if (document.activeElement === document.body) document.getElementById('content')?.focus({ preventScroll: true })
  })

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="notice import-note" role="note">
      <Icon name="alert" size={20} />
      <div>{children}</div>
    </div>
  )
}

/** The start sheet (design/import-spec.md section 3.3): what the export holds, filled in while it is read. */
function StartSheet({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const { t, tn, bytes, locale } = useI18n()
  const store = useUploadStore()
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const confirm = useRef<HTMLButtonElement>(null)
  const { state, reload } = useLoad(async (signal) => {
    let shown = 0
    const library = await analyse(offer.collected, signal, (done, total) => {
      if (done < total && Date.now() - shown < PROGRESS_MS) return
      shown = Date.now()
      setProgress({ done, total })
    })
    const [settings, usage, albums, onBox] = await Promise.all([getPhotosSettings(signal), getUsage(signal), listAlbums(signal), scanPhotos((id) => listFolder(id, signal))])
    const plan = await planImport(library, { monthly: settings.organize_by_month, onBox: onBox.files, albums, limit: usage.max_upload_bytes })
    return { library, plan, free: usage.volume_available_bytes }
  })

  const ready = state.status === 'ready' ? state.data : null
  const full = ready !== null && ready.plan.bytes > ready.free
  const canImport = ready !== null && !full && ready.plan.files.length > 0

  useEffect(() => {
    if (canImport) confirm.current?.focus()
  }, [canImport])

  const nodata = ready !== null && !ready.library.hasData
  const missing = ready?.library
  const partsMissing = missing !== undefined && !nodata && (missing.zips > 0 || missing.orphans > 0 || missing.picturesWithoutData > missing.pictures * 0.05)

  /** A row of the sheet; a grey bar and the second line keep their place while counting. Rows at 0 are left out unless `always`. */
  const row = (label: string, pick: (plan: NonNullable<typeof ready>['plan']) => number, sub?: string, always = false) =>
    !ready ? <Fact label={label} value={null} sub={sub} /> : always || pick(ready.plan) > 0 ? <Fact label={label} value={pick(ready.plan)} sub={sub} /> : null

  return (
    <Dialog title={t('gp.title')} onClose={onClose}>
      <div className="body" aria-busy={state.status === 'loading'}>
        <div className="import-lead">
          {state.status === 'loading' && <p className="num">{t('gp.reading', { done: progress.done, n: progress.total })}</p>}
          {/* In the page from the start, so that screen readers hear the sentence once the counts are in. */}
          <p role="status" className={ready ? undefined : 'sr-only'}>
            {ready && t('gp.intro')}
          </p>
        </div>
        {state.status === 'error' && (
          <Notice>
            <p role="alert">{t(errorKey(state.error))}</p>
            <button type="button" className="btn text" onClick={reload}>
              {t('retry')}
            </button>
          </Notice>
        )}
        {partsMissing && (
          <Notice>
            <b>{t('gp.missing.title')}</b>
            <p>
              {joinSentences(locale, [
                missing.zips > 0 ? tn('gp.missing.zips', missing.zips) : '',
                missing.withoutData.length > 0 ? tn('gp.missing.nojson', missing.withoutData.length) : '',
                missing.orphans > 0 ? tn('gp.missing.nomedia', missing.orphans) : '',
              ])}
            </p>
            <p>{t('gp.missing.fix')}</p>
          </Notice>
        )}
        {nodata && (
          <Notice>
            <p>{t('gp.nodata')}</p>
            <p>{t('gp.missing.fix')}</p>
          </Notice>
        )}
        {full && (
          <Notice>
            <p>{t('gp.space', { need: bytes(ready.plan.bytes), free: bytes(ready.free) })}</p>
          </Notice>
        )}
        {state.status !== 'error' && (
          <Facts>
            {row(t('gp.photos'), (plan) => plan.photos, undefined, true)}
            {row(t('gp.videos'), (plan) => plan.videos, t('gp.videos.sub'))}
            {!nodata && row(t('gp.albums'), (plan) => plan.albums, ready && ready.plan.albumsExisting > 0 ? tn('gp.albums.exist', ready.plan.albumsExisting) : undefined)}
            {!nodata && row(t('gp.favorites'), (plan) => plan.favorites)}
            {ready && ready.plan.there > 0 && <Fact label={t('gp.there')} value={ready.plan.there} sub={t('gp.there.sub')} />}
            <Fact label={t('gp.size')} value={ready ? bytes(ready.plan.bytes) : null} sub={ready ? t('gp.size.sub', { free: bytes(ready.free) }) : '\u00a0'} />
          </Facts>
        )}
        <p className="fine">{joinSentences(locale, [nodata ? '' : t('gp.note.data'), t('gp.note.time')])}</p>
      </div>
      <div className="row-end">
        <button type="button" className="btn plain" onClick={onClose}>
          {t('files.cancel')}
        </button>
        <button ref={confirm} type="button" className="btn primary" disabled={!canImport} onClick={() => ready && store.importTakeout(ready.plan)}>
          {t('gp.import')}
        </button>
      </div>
    </Dialog>
  )
}

/** Asks about a Google export dropped onto Photos or picked in Settings. */
export function ImportSheet() {
  const { t } = useI18n()
  const store = useUploadStore()
  const offer = useUploads((s) => s.offer)
  if (!offer) return null
  const close = () => {
    store.closeOffer()
    focusPage()
  }
  if (offer.kind === 'zips') {
    return (
      <Dialog title={t('gp.zip.title')} onClose={close}>
        <p>{t('gp.zip.text')}</p>
        <div className="row-end">
          <button type="button" className="btn primary" onClick={close}>
            {t('gp.zip.ok')}
          </button>
        </div>
      </Dialog>
    )
  }
  return <StartSheet key={offer.id} offer={offer} onClose={close} />
}
