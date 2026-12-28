import { useEffect, useId, useState, type ReactNode } from 'react'
import { createAlbum, fetchExplore, updateAlbum, type Album, type Explore, type SmartFilter } from '../api/collections'
import { errorKey } from '../api/errors'
import { thumbnailUrl } from '../api/files'
import { CATEGORIES, fetchPhotoCount, fetchPhotoPage, type Photo } from '../api/photos'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { Switch } from '../components/Switch'
import { useI18n } from '../i18n/useI18n'
import { canSave, datesReversed, draftOf, filterOf, hasCondition, type Draft } from './smart'

const PREVIEW_PHOTOS = 6
const PREVIEW_DELAY_MS = 250

function Row({ label, children, hint }: { label: string; hint?: string; children: ReactNode }) {
  const id = useId()
  return (
    <div className="srow">
      <label id={id} className="srow-lb">
        {label}
        {hint && <small>{hint}</small>}
      </label>
      <div className="ctl" role="group" aria-labelledby={id}>
        {children}
      </div>
    </div>
  )
}

/** A select over the options Explore knows, plus the saved value when the photos that had it are gone. */
function Choice({ label, value, options, onChange }: { label: string; value: string; options: readonly { value: string; text: string }[]; onChange: (value: string) => void }) {
  const { t } = useI18n()
  const known = options.some((option) => option.value === value)
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">{t('sm.any')}</option>
      {!known && value && <option value={value}>{value}</option>}
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.text}
        </option>
      ))}
    </select>
  )
}

/** The form of a smart album: a name and saved conditions, with a live preview of what matches (design/collections-spec.md section 7). */
export function SmartAlbumDialog({ album, initial, onSaved, onClose }: { album?: Album; initial?: Draft; onSaved: (album: Album) => void; onClose: () => void }) {
  const { t, tn } = useI18n()
  const [draft, setDraft] = useState<Draft>(() => initial ?? draftOf(album?.name ?? '', album?.filter ?? null))
  const [explore, setExplore] = useState<Explore | null>(null)
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ key: string; total: number; photos: Photo[] } | null>(null)
  const nameId = useId()
  const filter = filterOf(draft)
  const key = JSON.stringify(filter) // the filter's content as a stable value for the preview effect
  const reversed = datesReversed(draft)

  useEffect(() => {
    const controller = new AbortController()
    fetchExplore(controller.signal).then(setExplore, () => undefined)
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const conditions: SmartFilter = JSON.parse(key)
    if (!hasCondition(conditions) || reversed) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      Promise.all([fetchPhotoCount(conditions, controller.signal), fetchPhotoPage(conditions, null, PREVIEW_PHOTOS, controller.signal)]).then(([total, page]) => setPreview({ key, total, photos: page.items }), () => undefined)
    }, PREVIEW_DELAY_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [key, reversed])

  const set = (change: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...change }))
    setTouched(true)
    setFailure(null)
  }

  const save = async () => {
    setBusy(true)
    try {
      const saved = album ? await updateAlbum(album.id, { name: draft.name.trim(), filter }) : await createAlbum(draft.name.trim(), filter)
      onSaved(saved)
      onClose()
    } catch (cause) {
      setFailure(t(errorKey(cause)))
      setBusy(false)
    }
  }

  const shown = preview && preview.key === key && hasCondition(filter) && !reversed ? preview : null
  const folderOptions = (explore?.folders ?? []).filter((f) => f.folder_id !== null).map((f) => ({ value: f.folder_id ?? '', text: f.path }))
  const needOne = touched && !hasCondition(filter)
  return (
    <Dialog title={t(album ? 'sm.edit_title' : 'sm.new_title')} wide onClose={onClose}>
      <form
        className="dialog-form smart-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          if (canSave(draft)) void save()
        }}
      >
        <p className="hint">{t('sm.intro')}</p>
        <div className="field">
          <label htmlFor={nameId}>{t('al.name')}</label>
          <input id={nameId} className="input" value={draft.name} placeholder={t('al.name_ph')} maxLength={100} autoComplete="off" onChange={(event) => set({ name: event.target.value })} />
        </div>
        <div>
          <h3 className="flabel">{t('sm.conditions')}</h3>
          <div className="sm-card">
            <Row label={t('sm.date')}>
              <div className="dates">
                <input type="date" aria-label={t('sm.from')} value={draft.from} max={draft.to || undefined} onChange={(event) => set({ from: event.target.value })} />
                <input type="date" aria-label={t('sm.to')} value={draft.to} min={draft.from || undefined} onChange={(event) => set({ to: event.target.value })} />
              </div>
            </Row>
            <Row label={t('sm.camera')}>
              <Choice label={t('sm.camera')} value={draft.camera} options={(explore?.cameras ?? []).map((c) => ({ value: c.name, text: c.name }))} onChange={(camera) => set({ camera })} />
            </Row>
            <Row label={t('sm.place')}>
              <Choice label={t('sm.place')} value={draft.place} options={(explore?.places ?? []).map((c) => ({ value: c.name, text: c.name }))} onChange={(place) => set({ place })} />
            </Row>
            <Row label={t('sm.category')}>
              <Choice label={t('sm.category')} value={draft.category} options={CATEGORIES.map((c) => ({ value: c, text: t(`cat.${c}`) }))} onChange={(category) => set({ category })} />
            </Row>
            <Row label={t('sm.folder')} hint={t('sm.folder_hint')}>
              <Choice label={t('sm.folder')} value={draft.folder} options={folderOptions} onChange={(folder) => set({ folder })} />
            </Row>
            <div className="srow">
              <span id={`${nameId}-fav`} className="srow-lb">
                {t('sm.favorites')}
              </span>
              <Switch checked={draft.favorite} labelledBy={`${nameId}-fav`} onChange={(favorite) => set({ favorite })} />
            </div>
          </div>
        </div>
        {reversed && (
          <p className="hint err" role="alert">
            <Icon name="alert" size={14} />
            {t('sm.date_bad')}
          </p>
        )}
        {needOne && !reversed && (
          <p className="hint err" role="alert">
            <Icon name="alert" size={14} />
            {t('sm.need_one')}
          </p>
        )}
        <div className="sm-prev" aria-live="polite">
          {shown && (shown.total > 0 ? <span className="t">{tn('sm.matches', shown.total)}</span> : <span className="hint">{t('sm.matches_none')}</span>)}
          {shown && shown.photos.length > 0 && (
            <div className="sm-strip" aria-hidden="true">
              {shown.photos.map((photo) => (
                <i key={photo.id} style={{ backgroundImage: `url(${thumbnailUrl(photo.id, 128)})` }} />
              ))}
            </div>
          )}
        </div>
        {failure && (
          <p className="hint err" role="alert">
            <Icon name="alert" size={14} />
            {failure}
          </p>
        )}
        <div className="row-end">
          <button type="button" className="btn plain" onClick={onClose}>
            {t('files.cancel')}
          </button>
          <button type="submit" className="btn primary" disabled={busy || !canSave(draft)}>
            {t('sm.save')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
