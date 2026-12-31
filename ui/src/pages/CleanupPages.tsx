import { useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'
import { batchTrash, DUPLICATE_GROUP_CAP, fetchDuplicates, fetchLargest, type DuplicateGroup } from '../api/collections'
import { errorKey } from '../api/errors'
import { thumbnailUrl } from '../api/files'
import { downloadFile } from '../api/download'
import type { Photo } from '../api/photos'
import { restoreTrashItem } from '../api/trash'
import { Crumb, CollectionFrame, Heading } from '../collections/CollectionFrame'
import { allChosen, discards, groupKey, othersOf } from '../collections/duplicates'
import { useLoad } from '../collections/useLoad'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Icon } from '../components/Icon'
import type { Anchor } from '../components/floating'
import { Menu } from '../components/Menu'
import { LoadError, StateView } from '../components/StateView'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { useOnline } from '../shell/useOnline'
import { useToast } from '../toast/useToast'
import { usePageTitle } from '../shell/usePageTitle'

const LIBRARY = '/photos/library'

function RowsSkeleton({ label }: { label: string }) {
  return (
    <div className="lrows" role="status" aria-busy="true" aria-label={label}>
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i} className="sk-row">
          <i />
          <u>
            <b />
            <s />
          </u>
        </div>
      ))}
    </div>
  )
}

const pageLead = (title: string, parent: string) => (
  <>
    <Crumb to={LIBRARY} label={parent} phoneOnly />
    <h1 className="not-phone">{title}</h1>
  </>
)

type Pending = { groups: DuplicateGroup[]; photos: Photo[]; keepName: string | null }

function DuplicateCard({ group, keep, onKeep, onClean, disabled }: { group: DuplicateGroup; keep: string | undefined; onKeep: (id: string) => void; onClean: () => void; disabled: boolean }) {
  const { t, tn, bytes, locale } = useI18n()
  const date = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'medium', timeZone: 'UTC' })
  const others = group.items.length - 1
  const labelId = `dg-${groupKey(group)}`

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const next = group.items[(index + step + group.items.length) % group.items.length]
    onKeep(next.id)
    event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role=radio]')[group.items.indexOf(next)]?.focus()
  }

  return (
    <section className="dgroup" aria-labelledby={labelId}>
      <div className="gh">
        <b id={labelId}>{t('du.group', { n: group.items.length, size: bytes(group.size_bytes) })}</b>
        <button type="button" className="btn plain" disabled={disabled || keep === undefined} onClick={onClean}>
          {tn('du.clean_group', others)}
        </button>
      </div>
      <div className="dopts" role="radiogroup" aria-label={t('du.keep')}>
        {group.items.map((photo, index) => {
          const on = photo.id === keep
          return (
            <button
              key={photo.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={t('du.keep_pick', { name: photo.name })}
              tabIndex={on || (keep === undefined && index === 0) ? 0 : -1}
              className="dopt"
              onClick={() => onKeep(photo.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <span className="im" style={{ backgroundImage: `url(${thumbnailUrl(photo.id, 256)})` }}>
                {index === 0 && <span className="tag">{t('du.oldest')}</span>}
                <span className="rd">
                  <Icon name="check" size={14} />
                </span>
              </span>
              <span className="nm trunc">{photo.name}</span>
              <span className="sub">
                {photo.folder_path || t('nav.files')} · {date.format(Date.parse(photo.taken_at))}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** Duplicates: exact copies found by content. Choosing and confirming come first; nothing moves before that (R-078). */
export function DuplicatesPage() {
  const { t, tn, bytes } = useI18n()
  usePageTitle(t('du.title'))
  const online = useOnline()
  const toast = useToast()
  const { state, reload } = useLoad(fetchDuplicates, true)
  const [keep, setKeep] = useState<Record<string, string>>({})
  const [pending, setPending] = useState<Pending | null>(null)
  const groups = state.status === 'ready' ? state.data : []
  const ready = allChosen(groups, keep)
  const wasted = groups.reduce((sum, g) => sum + g.wasted_bytes, 0)

  const clean = async () => {
    if (!pending) return
    try {
      const refs = await batchTrash(pending.photos.map((p) => p.id))
      const size = pending.photos.reduce((sum, p) => sum + p.size_bytes, 0)
      toast({
        text: `${tn('photos.trashed', pending.photos.length)}. ${t('du.freed', { size: bytes(size) })}`,
        action: { label: t('files.undo'), run: () => void Promise.all(refs.map((ref) => restoreTrashItem(ref.trash_id))).finally(reload) },
      })
    } catch (cause) {
      toast({ text: t(errorKey(cause)) })
    }
    reload()
  }

  let body
  if (state.status === 'loading') body = <RowsSkeleton label={t('du.loading')} />
  else if (state.status === 'error') body = <LoadError error={state.error} onRetry={reload} />
  else if (groups.length === 0) body = <StateView icon="copy" title={t('du.empty_title')} text={t('du.empty_text')} />
  else {
    body = (
      <>
        <p className="note">{t('du.intro')}</p>
        <p className="dsum" aria-live="polite">
          {tn('du.summary', groups.length, { size: bytes(wasted) })}
          <button type="button" className="btn tint" disabled={!online || !ready} onClick={() => setPending({ groups, photos: discards(groups, keep), keepName: null })}>
            {t('du.clean_all')}
          </button>
        </p>
        {!ready && <p className="note">{t('du.choose')}</p>}
        {groups.length >= DUPLICATE_GROUP_CAP && <p className="note">{t('du.cap')}</p>}
        {groups.map((group) => (
          <DuplicateCard
            key={groupKey(group)}
            group={group}
            keep={keep[groupKey(group)]}
            disabled={!online}
            onKeep={(id) => setKeep((prev) => ({ ...prev, [groupKey(group)]: id }))}
            onClean={() => setPending({ groups: [group], photos: othersOf(group, keep[groupKey(group)]), keepName: group.items.find((p) => p.id === keep[groupKey(group)])?.name ?? '' })}
          />
        ))}
      </>
    )
  }

  return (
    <CollectionFrame lead={pageLead(t('du.title'), t('nav.library'))}>
      <Heading title={t('du.title')} phoneOnly />
      {body}
      {pending && (
        <ConfirmDialog
          title={tn('du.confirm_title', pending.photos.length)}
          text={pending.keepName !== null ? t('du.confirm_text', { keep: pending.keepName }) : t('du.confirm_all_text', { g: pending.groups.length, n: pending.photos.length })}
          confirmLabel={t('photos.trash')}
          onClose={() => setPending(null)}
          onConfirm={clean}
        />
      )}
    </CollectionFrame>
  )
}

const LIMITS = [12, 24, 36, 50, 200]

/** Largest Photos: the files that take the most space, each with a bar relative to the largest. */
export function LargestPage() {
  const { t, tn, bytes, locale } = useI18n()
  usePageTitle(t('lg.title'))
  const online = useOnline()
  const toast = useToast()
  const navigate = useNavigate()
  const [shown, setShown] = useState(LIMITS[0])
  const [menu, setMenu] = useState<{ anchor: Anchor; photo: Photo } | null>(null)
  const { state, reload } = useLoad((signal) => fetchLargest(LIMITS[LIMITS.length - 1], signal), true)
  const date = new Intl.DateTimeFormat(INTL_TAGS[locale], { dateStyle: 'medium', timeZone: 'UTC' })
  const photos = state.status === 'ready' ? state.data : []
  const largest = photos[0]?.size_bytes ?? 1

  const trash = async (photo: Photo) => {
    try {
      const refs = await batchTrash([photo.id])
      toast({ text: tn('photos.trashed', 1), action: { label: t('files.undo'), run: () => void Promise.all(refs.map((ref) => restoreTrashItem(ref.trash_id))).finally(reload) } })
    } catch (cause) {
      toast({ text: t(errorKey(cause)) })
    }
    reload()
  }

  let body
  if (state.status === 'loading') body = <RowsSkeleton label={t('lg.loading')} />
  else if (state.status === 'error') body = <LoadError error={state.error} onRetry={reload} />
  else if (photos.length === 0) body = <StateView icon="image" title={t('coll.empty_title')} text={t('lg.intro')} />
  else {
    body = (
      <>
        <p className="note">{t('lg.intro')}</p>
        <ul className="lrows">
          {photos.slice(0, shown).map((photo) => (
            <li key={photo.id} className="lr">
              <span className="th" style={{ backgroundImage: `url(${thumbnailUrl(photo.id, 128)})` }} aria-hidden="true" />
              <span className="mid">
                <b className="trunc">{photo.name}</b>
                <span className="trunc">
                  {photo.folder_path || t('nav.files')} · {date.format(Date.parse(photo.taken_at))}
                </span>
                <span className="bar2" aria-hidden="true">
                  <i style={{ width: `${Math.max(2, (photo.size_bytes / largest) * 100)}%` }} />
                </span>
              </span>
              <span className="sz">{bytes(photo.size_bytes)}</span>
              <button
                type="button"
                className="ibtn"
                aria-label={t('files.actions', { name: photo.name })}
                aria-haspopup="menu"
                onClick={(event) => {
                  setMenu({ anchor: event.currentTarget, photo })
                }}
              >
                <Icon name="more" size={20} />
              </button>
            </li>
          ))}
        </ul>
        {shown < photos.length && (
          <button type="button" className="btn plain more-btn" onClick={() => setShown((n) => LIMITS.find((limit) => limit > n) ?? n)}>
            {t('lg.show_more')}
          </button>
        )}
      </>
    )
  }

  return (
    <CollectionFrame lead={pageLead(t('lg.title'), t('nav.library'))}>
      <Heading title={t('lg.title')} phoneOnly />
      {body}
      {menu && (
        <Menu
          anchor={menu.anchor}
          label={t('files.actions', { name: menu.photo.name })}
          onClose={() => setMenu(null)}
          items={[
            { label: t('photos.show_in_folder'), icon: 'folder', onSelect: () => void navigate(`/files${menu.photo.folder_id ? `/${encodeURIComponent(menu.photo.folder_id)}` : ''}?select=${encodeURIComponent(menu.photo.id)}`) },
            { label: t('download.action'), icon: 'download', onSelect: () => downloadFile(menu.photo.id) },
            { label: t('photos.trash'), icon: 'trash', danger: true, separated: true, disabled: !online, onSelect: () => void trash(menu.photo) },
          ]}
        />
      )}
    </CollectionFrame>
  )
}
