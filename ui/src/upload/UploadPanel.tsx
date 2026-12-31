import { useEffect, useRef, useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icon'
import { INTL_TAGS } from '../i18n/locale'
import { useI18n } from '../i18n/useI18n'
import { ImportSummary } from '../takeout/ImportSummary'
import { durationParts, headerOf, isRunning, remainingSeconds, type Header, type PauseReason, type Row } from './model'
import { UploadDetails } from './UploadDetails'
import { useUploadStore, useUploads } from './useUpload'

const RING_R = 11
const RING_LENGTH = 2 * Math.PI * RING_R
/** From this much remaining time on, the panel asks to keep the tab open. */
const LONG_SECONDS = 600

type Tone = 'busy' | 'spin' | 'wait' | 'ok' | 'warn' | 'err'
const GLYPHS = { wait: 'pause', warn: 'alert', err: 'alert', ok: 'check' } as const

function Ring({ fraction, tone }: { fraction: number; tone: Tone }) {
  return (
    <span className={`ring-wrap ${tone}`} aria-hidden="true">
      <svg className={tone === 'spin' ? 'ring turn' : 'ring'} viewBox="0 0 28 28">
        <circle className="tr" cx="14" cy="14" r={RING_R} />
        <circle className="fg" cx="14" cy="14" r={RING_R} strokeDasharray={RING_LENGTH} strokeDashoffset={RING_LENGTH * (1 - (tone === 'spin' ? 0.28 : fraction))} />
      </svg>
      {tone !== 'busy' && tone !== 'spin' && <Icon name={GLYPHS[tone]} size={14} />}
    </span>
  )
}

function Bar({ name, fraction }: { name: string; fraction: number }) {
  return (
    <div className="pbar" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}>
      <i style={{ width: `${fraction * 100}%` }} />
    </div>
  )
}

const join = (...parts: (string | false)[]) => parts.filter(Boolean).join(' · ')

interface RowProps {
  row: Row
  pause: PauseReason | null
  /** For a button of the row that takes itself away: the focus goes to the panel's title, not to the page. */
  onAct: (act: () => void) => void
}

/** A dropped folder: one row for all its files. */
function FolderRow({ row, pause, onAct, onDetails }: RowProps & { onDetails: (id: string) => void }) {
  const { t, tn, bytes, locale } = useI18n()
  const store = useUploadStore()
  const { counts } = row
  const running = row.status === 'waiting' || row.status === 'uploading'
  const problems = counts.failed + counts.large > 0
  const there = counts.there > 0 && t('upload.there', { n: counts.there })
  const bad = join(counts.failed > 0 && t('upload.sum.failed', { n: counts.failed }), counts.large > 0 && t('upload.sum.large', { n: counts.large }))
  const renamed = counts.renamed > 0 && <div className="st">{t('upload.sum.renamed', { n: counts.renamed })}</div>
  const names = row.largeNames.concat(counts.large > row.largeNames.length ? [t('upload.more', { n: counts.large - row.largeNames.length })] : [])

  return (
    <li className="up-row">
      <Icon name="folder" size={22} />
      <div className="t">
        <div className="nm trunc">{row.name}</div>
        {row.savedAs && <div className="st">{t('upload.saved_as', { name: row.savedAs })}</div>}
        {running && (
          <>
            <Bar name={row.name} fraction={row.total > 0 ? row.loaded / row.total : 0} />
            {pause && <div className={pause === 'full' ? 'st warn' : 'st'}>{t(`upload.paused.${pause}`)}</div>}
            {row.toSend > 0 && <div className="st">{join(tn('upload.files_done', row.toSend, { done: counts.uploaded }), t('upload.progress', { loaded: bytes(row.loaded), total: bytes(row.total) }))}</div>}
            {(there || row.merge) && <div className="st">{join(there, row.merge && t('upload.merge'))}</div>}
            {counts.large > 0 && <div className="st warn">{tn('upload.large', counts.large, { limit: bytes(row.limit), names: new Intl.ListFormat(INTL_TAGS[locale], { type: 'conjunction' }).format(names) })}</div>}
            {counts.failed > 0 && <div className="st err">{t('upload.sum.failed', { n: counts.failed })}</div>}
          </>
        )}
        {row.status === 'stopped' && (
          <>
            <div className="st">{join(counts.uploaded > 0 && t('upload.sum.done', { n: counts.uploaded }), there, counts.cancelled > 0 && t('upload.sum.cancelled', { n: counts.cancelled }))}</div>
            {bad && <div className="st err">{bad}</div>}
            {renamed}
          </>
        )}
        {row.status === 'finished' && (
          <>
            {(counts.uploaded > 0 || there) && <div className={counts.uploaded > 0 && !problems ? 'st ok' : 'st'}>{join(counts.uploaded > 0 && t('upload.sum.done', { n: counts.uploaded }), there)}</div>}
            {counts.uploaded === 0 && !problems && row.foldersMade > 0 && <div className="st">{tn('upload.sum.folders', row.foldersMade)}</div>}
            {bad && <div className="st err">{bad}</div>}
            {renamed}
          </>
        )}
        <div className="up-act">
          {pause === 'full' && running && (
            <button type="button" className="btn text" onClick={() => onAct(() => store.resume())}>
              {t('retry')}
            </button>
          )}
          {row.status === 'stopped' && (
            <button type="button" className="btn text" onClick={() => onAct(() => store.again(row.id, 'cancelled'))}>
              {t('upload.continue')}
            </button>
          )}
          {!running && counts.failed > 0 && (
            <button type="button" className="btn text" onClick={() => onAct(() => store.again(row.id, 'failed'))}>
              {t('upload.retry_failed')}
            </button>
          )}
          {row.status === 'finished' && (problems || counts.renamed > 0) && (
            <button type="button" className="btn text" onClick={() => onDetails(row.id)}>
              {t('upload.details')}
            </button>
          )}
        </div>
      </div>
    </li>
  )
}

/** A Google Photos import: one row (design/import-spec.md section 3.5). */
function ImportRow({ row, pause, onAct, onSummary }: RowProps & { onSummary: (id: string) => void }) {
  const { t, tn, bytes } = useI18n()
  const store = useUploadStore()
  const { counts } = row
  const running = isRunning(row)
  const failed = counts.failed + row.albumsFailed
  const there = counts.there > 0 && t('upload.there', { n: counts.there })
  const imported = counts.uploaded > 0 && tn('gp.imported', counts.uploaded)
  const name = t('gp.name')

  return (
    <li className="up-row">
      <Icon name="image" size={22} />
      <div className="t">
        <div className="nm trunc">{name}</div>
        {running && (
          <>
            <Bar name={name} fraction={row.total > 0 ? row.loaded / row.total : 1} />
            {pause && <div className={pause === 'full' ? 'st warn' : 'st'}>{t(`upload.paused.${pause}`)}</div>}
            {row.status === 'finishing' ? (
              imported && <div className="st">{imported}</div>
            ) : (
              <>
                {row.toSend > 0 && <div className="st">{join(t('gp.progress', { done: counts.uploaded, n: row.toSend }), t('upload.progress', { loaded: bytes(row.loaded), total: bytes(row.total) }))}</div>}
                {there && <div className="st">{there}</div>}
              </>
            )}
          </>
        )}
        {row.status === 'stopped' && (imported || there) && <div className="st">{join(imported, there)}</div>}
        {row.status === 'finished' && (imported || there) && <div className={imported && failed === 0 ? 'st ok' : 'st'}>{join(imported, there)}</div>}
        {failed > 0 && <div className="st err">{t('upload.sum.failed', { n: failed })}</div>}
        <div className="up-act">
          {pause === 'full' && running && (
            <button type="button" className="btn text" onClick={() => onAct(() => store.resume())}>
              {t('retry')}
            </button>
          )}
          {row.status === 'stopped' && (
            <button type="button" className="btn text" onClick={() => onAct(() => store.again(row.id, 'cancelled'))}>
              {t('upload.continue')}
            </button>
          )}
          {row.status === 'finished' && (
            <>
              {failed > 0 && (
                <button type="button" className="btn text" onClick={() => onAct(() => store.again(row.id, 'failed'))}>
                  {t('upload.retry_failed')}
                </button>
              )}
              <button type="button" className="btn text" onClick={() => onSummary(row.id)}>
                {t('gp.show_summary')}
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  )
}

/** A loose file: its own row, with its own cancel and retry. */
function FileRow({ row, pause, onAct }: RowProps) {
  const { t, bytes, locale } = useI18n()
  const store = useUploadStore()
  const fraction = row.total > 0 ? row.loaded / row.total : 0
  const running = row.status === 'waiting' || row.status === 'uploading'
  const { failed, cancelled, uploaded } = row.counts

  let status: string
  let tone = ''
  if (running) {
    if (pause) status = t(`upload.paused.${pause}`)
    else if (row.status === 'waiting') status = t('upload.status.waiting')
    else status = `${new Intl.NumberFormat(INTL_TAGS[locale], { style: 'percent' }).format(fraction)} · ${t('upload.progress', { loaded: bytes(row.loaded), total: bytes(row.total) })}`
  } else if (failed > 0) {
    status = t(row.error ?? 'error.UNKNOWN')
    tone = ' err'
  } else if (cancelled > 0) status = t('upload.status.cancelled')
  else {
    status = t('upload.status.done')
    tone = ' ok'
  }

  return (
    <li className={cancelled > 0 ? 'up-row off' : 'up-row'}>
      <Icon name="file" size={22} />
      <div className="t">
        <div className="nm trunc">{row.name}</div>
        {row.status === 'uploading' && <Bar name={row.name} fraction={fraction} />}
        <div className={`st${tone}`}>{status}</div>
        {uploaded > 0 && row.savedAs && <div className="st">{t('upload.saved_as', { name: row.savedAs })}</div>}
        {pause === 'full' && running && (
          <div className="up-act">
            <button type="button" className="btn text" onClick={() => onAct(() => store.resume())}>
              {t('retry')}
            </button>
          </div>
        )}
      </div>
      {running && (
        <button type="button" className="ibtn" aria-label={t('upload.cancel', { name: row.name })} onClick={() => store.stop([row.id])}>
          <Icon name="x" size={16} />
        </button>
      )}
      {/* A file over the limit can only fail again. */}
      {!running && (failed > 0 || cancelled > 0) && row.error !== 'error.PAYLOAD_TOO_LARGE' && (
        <button type="button" className="btn text" aria-label={t('upload.retry', { name: row.name })} onClick={() => onAct(() => store.again(row.id, failed > 0 ? 'failed' : 'cancelled'))}>
          {t('retry')}
        </button>
      )}
    </li>
  )
}

/** Bottom-end card listing every upload of this session (design/app-spec.md section 4, import-spec.md section 2). */
export function UploadPanel() {
  const { t, tn, locale } = useI18n()
  const store = useUploadStore()
  const snapshot = useUploads((s) => s)
  const [minimized, setMinimized] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [detailsOf, setDetailsOf] = useState<string | null>(null)
  const [summaryOf, setSummaryOf] = useState<string | null>(null)
  const [imported, setImported] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [said, setSaid] = useState({ key: '', text: '' })
  const title = useRef<HTMLElement>(null)
  const heldFocus = useRef(false)
  const answered = useRef(0)
  const { rows, pause, active, reading, checking, drops } = snapshot
  const header = headerOf(snapshot)
  const shown = header !== null

  // The remaining-time estimate ticks once a second while something is running.
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])

  // After a drop the focus goes to the panel's title; when the panel goes away, to the page's main area.
  useEffect(() => {
    if (shown && drops > answered.current && title.current) {
      answered.current = drops
      title.current.focus({ preventScroll: true })
    }
    if (!shown && heldFocus.current) {
      heldFocus.current = false
      document.getElementById('content')?.focus({ preventScroll: true })
    }
  }, [shown, drops])

  // An import that ends opens a minimized panel; the summary waits to be asked for.
  const ended = rows.some((row) => row.kind === 'import' && row.status === 'finished')
  if (ended !== imported) {
    setImported(ended)
    if (ended) setMinimized(false)
  }

  if (!header) return null

  const loaded = rows.reduce((sum, row) => sum + row.loaded, 0)
  const total = rows.reduce((sum, row) => sum + row.total, 0)
  const elapsed = snapshot.clock.ms + (snapshot.clock.since === null ? 0 : Math.max(0, now - snapshot.clock.since))
  const left = header.state === 'active' ? remainingSeconds(loaded, total, elapsed) : null
  const percent = (value: number) => new Intl.NumberFormat(INTL_TAGS[locale], { style: 'percent' }).format(value)

  /** Only imports in the panel: it speaks of the import. */
  const only = rows.length > 0 && rows.every((row) => row.kind === 'import')

  const titleText = (h: Header): string => {
    if (only) {
      switch (h.state) {
        case 'paused':
          return t('gp.paused')
        case 'active':
          return tn('gp.active', Math.max(1, h.n))
        case 'stopped':
          return t('gp.stopped')
        case 'partial':
          return tn('gp.partial', h.n)
        case 'done':
        case 'there':
          return t('gp.done')
      }
    }
    switch (h.state) {
      case 'finishing':
        return t('gp.finishing')
      case 'reading':
        return reading?.name ? t('upload.scan.title', { name: reading.name }) : t('upload.scan.title_many')
      case 'checking':
        return t('upload.check.title')
      case 'paused':
        return t('upload.title.paused')
      case 'active':
        return tn('upload.title.active', Math.max(1, h.n))
      case 'partial':
        return tn('upload.title.partial', h.n)
      case 'there':
        return t('upload.title.there')
      case 'stopped':
      case 'cancelled':
        return t('upload.title.cancelled')
      case 'failed':
        return t('upload.title.failed')
      case 'done':
        return t('upload.title.done')
    }
  }

  const to = t('upload.to', { folder: snapshot.destName })
  let subtitle: string
  if (header.state === 'reading') subtitle = tn('upload.scan.found', reading?.found ?? 0)
  else if (header.state === 'checking') subtitle = tn('upload.scan.found', checking?.found ?? 0)
  else if (header.state === 'paused' || header.state === 'finishing') subtitle = t('upload.keep_open')
  else if (left === null) subtitle = to
  else {
    const { unit, value } = durationParts(left)
    const time = new Intl.NumberFormat(INTL_TAGS[locale], { style: 'unit', unitDisplay: 'narrow', unit }).format(value)
    subtitle = join(t('upload.left', { time }), left > LONG_SECONDS ? t('upload.keep_open') : to)
  }

  const tones: Record<Header['state'], Tone> = { reading: 'spin', checking: 'spin', paused: pause === 'full' ? 'warn' : 'wait', active: 'busy', finishing: 'spin', stopped: 'warn', cancelled: 'warn', partial: 'err', failed: 'err', there: 'ok', done: 'ok' }
  const early = header.state === 'reading' || header.state === 'checking'

  // Screen readers hear each change of state and every tenth, not the title that counts down with every file.
  const tenth = header.state === 'active' && total > 0 ? Math.floor((loaded / total) * 10) : 0
  const announceKey = `${locale}|${header.state}|${pause ?? ''}|${tenth}`
  if (said.key !== announceKey) {
    const text = tenth > 0 ? t('upload.announce', { percent: percent(tenth / 10) }) : [titleText(header), header.state === 'paused' && pause ? t(`upload.paused.${pause}`) : ''].filter(Boolean).join('. ')
    setSaid({ key: announceKey, text })
  }

  // Albums and favorites are still to come: stopping now asks too.
  const importing = rows.some((row) => row.kind === 'import' && isRunning(row))
  const importOnly = importing && rows.filter(isRunning).every((row) => row.kind === 'import')

  const closeAll = () => {
    const folders = rows.some((row) => row.kind !== 'file')
    store.stopReading()
    store.stop()
    // Folder rows stay, to say what arrived and to continue; loose files only: the panel closes.
    if (!folders) store.clear()
  }

  const close = () => {
    if (early) {
      store.stopReading()
      store.stop()
    } else if (!active) store.clear()
    else if (importing || rows.some((row) => row.kind === 'folder') || rows.reduce((sum, row) => sum + row.counts.left, 0) > 1) setConfirming(true)
    else closeAll()
  }

  const remaining = rows.reduce((sum, row) => sum + row.counts.left, 0)
  const actThenFocusTitle = (act: () => void) => {
    act()
    title.current?.focus({ preventScroll: true })
  }

  return (
    <section
      className="up"
      aria-label={t('upload.panel')}
      onFocus={() => (heldFocus.current = true)}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) heldFocus.current = false
      }}
    >
      <div className="up-h">
        <Ring fraction={total > 0 ? loaded / total : 0} tone={tones[header.state]} />
        <div className="t">
          <b ref={title} className="trunc" tabIndex={-1}>
            {titleText(header)}
          </b>
          <span className="trunc">{subtitle}</span>
        </div>
        <span className="sr-only" role="status">
          {said.text}
        </span>
        {!early && (
          <button type="button" className="ibtn" aria-expanded={!minimized} aria-label={minimized ? t('upload.expand') : t('upload.minimize')} onClick={() => setMinimized(!minimized)}>
            <Icon name="chevD" size={18} className={minimized ? 'flip' : undefined} />
          </button>
        )}
        <button type="button" className="ibtn" aria-label={early ? t('upload.scan.stop') : importOnly ? t('gp.stop') : t('upload.close')} onClick={close}>
          <Icon name="x" size={18} />
        </button>
      </div>
      {!minimized && !early && (
        <ul className="up-list">
          {rows.map((row) => {
            if (row.kind === 'folder') return <FolderRow key={row.id} row={row} pause={pause} onAct={actThenFocusTitle} onDetails={setDetailsOf} />
            if (row.kind === 'import') return <ImportRow key={row.id} row={row} pause={pause} onAct={actThenFocusTitle} onSummary={setSummaryOf} />
            return <FileRow key={row.id} row={row} pause={pause} onAct={actThenFocusTitle} />
          })}
        </ul>
      )}
      {confirming && (
        <Dialog title={t(importOnly ? 'gp.stop.title' : 'upload.cancel_all.title')} onClose={() => setConfirming(false)}>
          {importOnly ? (
            <p>{t('gp.stop.text')}</p>
          ) : (
            <>
              <p>{t('upload.cancel_all.text', { n: remaining })}</p>
              {rows.some((row) => row.kind !== 'file') && <p>{t('upload.cancel_all.resume')}</p>}
            </>
          )}
          <div className="row-end">
            <button
              type="button"
              className="btn plain"
              onClick={() => {
                closeAll()
                setConfirming(false)
                // The button that opened the dialog may be gone.
                window.setTimeout(() => title.current?.focus({ preventScroll: true }))
              }}
            >
              {t(importOnly ? 'gp.stop.confirm' : 'upload.cancel_all.confirm')}
            </button>
            {/* `autofocus` is what the dialog looks for: Return must not end a long upload. */}
            <button ref={(el) => el?.setAttribute('autofocus', '')} type="button" className="btn primary" onClick={() => setConfirming(false)}>
              {t(importOnly ? 'gp.stop.keep' : 'upload.cancel_all.keep')}
            </button>
          </div>
        </Dialog>
      )}
      {summaryOf && (
        <ImportSummary
          id={summaryOf}
          onClose={() => {
            setSummaryOf(null)
            window.setTimeout(() => {
              if (document.activeElement === document.body) title.current?.focus({ preventScroll: true })
            })
          }}
        />
      )}
      {detailsOf && (
        <UploadDetails
          id={detailsOf}
          onClose={() => {
            setDetailsOf(null)
            // Retry Failed takes the button that opened the dialog away.
            window.setTimeout(() => {
              if (document.activeElement === document.body) title.current?.focus({ preventScroll: true })
            })
          }}
        />
      )}
    </section>
  )
}
