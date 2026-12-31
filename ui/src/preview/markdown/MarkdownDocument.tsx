import { useCallback, useDeferredValue, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { accountHeader, accountLost, ApiError } from '../../api/client'
import { ensureOk } from '../../api/download'
import { errorKey } from '../../api/errors'
import { getFile, saveContent, type FileItem } from '../../api/files'
import { Icon } from '../../components/Icon'
import type { MessageKey } from '../../i18n/messages/en'
import { useI18n } from '../../i18n/useI18n'
import { fitsLimit, isConflict, MAX_CONTENT_BYTES } from './editor'
import { MarkdownBody } from './MarkdownBody'
import { UnsavedDialog } from './UnsavedDialog'

interface Props {
  id: string
  name: string
  sizeBytes: number
  /** Where the text is read from. */
  src: string
  download: string
  resolveImage?: (src: string) => Promise<string | null>
  /** Present only for files the signed-in user owns: it switches editing on and hears about each successful save. */
  onSaved?: (item: FileItem) => void
  /** Reports whether there is text that has not been saved, so closing the preview can ask first. */
  onDirtyChange?: (dirty: boolean) => void
  /** The preview was asked to close over unsaved text: the alert asks, then `onClose` or `onKeep` follows. */
  closing?: boolean
  onClose?: () => void
  onKeep?: () => void
}

interface Loaded {
  text: string
  /** The version the text belongs to (the `If-Match` of the next save); null when the file is not editable here. */
  updatedAt: string | null
}

type Load = { status: 'loading' } | { status: 'error'; key: MessageKey } | { status: 'ready' }
type Save = { status: 'idle' } | { status: 'saving' } | { status: 'saved' } | { status: 'conflict' } | { status: 'failed'; key: MessageKey }

async function fetchDocument(id: string, src: string, withVersion: boolean, signal: AbortSignal): Promise<Loaded> {
  // The version is read first: if the file changes in between, the text is newer than the version and a save is refused rather than lost.
  const updatedAt = withVersion ? (await getFile(id, signal)).updated_at : null
  const headers = accountHeader()
  let response: Response
  try {
    response = await fetch(src, { signal, cache: 'no-store', credentials: 'same-origin', headers })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError(0, 'NETWORK', 'network error')
  }
  await ensureOk(response)
  return { text: await response.text(), updatedAt }
}

/** A Markdown file rendered like a document; for the user's own files it also has a split editor with live preview and Save. */
export default function MarkdownDocument({ id, name, sizeBytes, src, download, resolveImage, onSaved, onDirtyChange, closing = false, onClose, onKeep }: Props) {
  const { t, bytes } = useI18n()
  const editable = onSaved !== undefined
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [saved, setSaved] = useState('')
  const [draft, setDraft] = useState('')
  const [version, setVersion] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState<'edit' | 'preview'>('edit')
  const [save, setSave] = useState<Save>({ status: 'idle' })
  const [discarding, setDiscarding] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const source = useRef<HTMLTextAreaElement>(null)
  const tooLarge = sizeBytes > MAX_CONTENT_BYTES

  const dirty = editing && draft !== saved
  const saving = save.status === 'saving'

  useEffect(() => {
    if (tooLarge) return
    const controller = new AbortController()
    fetchDocument(id, src, editable, controller.signal).then(
      (loaded) => {
        setSaved(loaded.text)
        setDraft(loaded.text)
        setVersion(loaded.updatedAt)
        setSave({ status: 'idle' })
        setLoad({ status: 'ready' })
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) setLoad({ status: 'error', key: errorKey(cause) })
      },
    )
    return () => controller.abort()
  }, [id, src, editable, tooLarge, attempt])

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])
  useEffect(() => {
    if (!dirty) return
    // A tab whose account is gone reloads, and nothing of it can be saved any more.
    const warn = (event: BeforeUnloadEvent) => {
      if (!accountLost()) event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  useEffect(() => {
    if (editing) source.current?.focus({ preventScroll: true })
  }, [editing])

  /** Saves over the version `expected`; says whether that worked. */
  const commit = useCallback(
    async (expected: string) => {
      if (!fitsLimit(draft)) {
        setSave({ status: 'failed', key: 'error.PAYLOAD_TOO_LARGE' })
        return false
      }
      setSave({ status: 'saving' })
      try {
        const item = await saveContent(id, draft, expected)
        setSaved(draft)
        setVersion(item.updated_at)
        setSave({ status: 'saved' })
        onSaved?.(item)
        return true
      } catch (cause) {
        setSave(isConflict(cause) ? { status: 'conflict' } : { status: 'failed', key: errorKey(cause) })
        return false
      }
    },
    [draft, id, onSaved],
  )

  const submit = () => {
    if (version && dirty && !saving) void commit(version)
  }

  /** The user chose to replace what is stored: take the stored version number, then save the text on screen over it. */
  const overwrite = async () => {
    setSave({ status: 'saving' })
    try {
      await commit((await getFile(id)).updated_at)
    } catch (cause) {
      setSave({ status: 'failed', key: errorKey(cause) })
    }
  }

  const keepEditing = () => {
    setDiscarding(false)
    onKeep?.()
  }
  /** Leaves what asked: the preview if it is closing, else the editor. */
  const leave = () => {
    if (closing) return onClose?.()
    setDiscarding(false)
    setEditing(false)
  }
  const saveAndLeave = async () => {
    if (version && (await commit(version))) leave()
    else keepEditing() // the banner says what went wrong
  }

  const reload = () => {
    setLoad({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (editing && (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault()
      submit()
    }
  }

  const downloadLink = (
    <a className="btn primary" href={download} download={name}>
      <Icon name="download" size={16} />
      {t('preview.download')}
    </a>
  )

  if (tooLarge || load.status === 'error') {
    return (
      <div className="state pv-state">
        <span className="big gray" aria-hidden="true">
          <Icon name="doc" size={44} />
        </span>
        <h2>{t(tooLarge ? 'md.too_large.title' : 'md.error.title')}</h2>
        <p>{tooLarge ? t('md.too_large.text', { size: bytes(sizeBytes) }) : t(load.status === 'error' ? load.key : 'error.UNKNOWN')}</p>
        {!tooLarge && (
          <button type="button" className="btn plain" onClick={reload}>
            {t('retry')}
          </button>
        )}
        {downloadLink}
      </div>
    )
  }
  if (load.status === 'loading') return <div className="pv-img loading" role="status" aria-label={t('loading')} />

  const statusText = dirty ? t('md.unsaved') : save.status === 'saving' ? t('md.saving') : save.status === 'saved' ? t('md.saved') : ''

  return (
    <div className="md" onKeyDown={onKeyDown}>
      {editable && (
        <div className="md-bar">
          {editing ? (
            <>
              <div className="seg md-tabs" role="group" aria-label={t('md.view')}>
                <button type="button" aria-pressed={tab === 'edit'} onClick={() => setTab('edit')}>
                  {t('md.edit')}
                </button>
                <button type="button" aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>
                  {t('md.preview')}
                </button>
              </div>
              <span className="md-status" role="status">
                {statusText}
              </span>
              <button type="button" className="btn plain" onClick={() => (dirty ? setDiscarding(true) : setEditing(false))}>
                {t('md.done')}
              </button>
              <button type="button" className="btn primary" disabled={!dirty || saving} onClick={submit}>
                {t('md.save')}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn plain"
              onClick={() => {
                setSave({ status: 'idle' })
                setEditing(true)
              }}
            >
              <Icon name="edit" size={16} />
              {t('md.edit')}
            </button>
          )}
        </div>
      )}
      {save.status === 'conflict' && (
        <div className="md-banner" role="alert">
          <div>
            <strong>{t('md.conflict.title')}</strong>
            <span>{t('md.conflict.text')}</span>
          </div>
          <button type="button" className="btn plain" onClick={reload}>
            {t('md.reload')}
          </button>
          <button type="button" className="btn danger" onClick={() => void overwrite()}>
            {t('md.overwrite')}
          </button>
        </div>
      )}
      {save.status === 'failed' && (
        <div className="md-banner" role="alert">
          <div>
            <strong>{t('md.save_failed')}</strong>
            <span>{t(save.key)}</span>
          </div>
        </div>
      )}
      <div className={editing ? 'md-split' : 'md-single'} data-tab={tab}>
        {editing && (
          <textarea
            ref={source}
            className="md-source"
            aria-label={t('md.source')}
            spellCheck={false}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              if (save.status !== 'conflict') setSave({ status: 'idle' })
            }}
          />
        )}
        <Rendered text={editing ? draft : saved} resolveImage={resolveImage} name={name} />
      </div>
      {(discarding || closing) && (
        <UnsavedDialog
          name={name}
          saving={saving}
          onSave={() => void saveAndLeave()}
          onDiscard={() => {
            setDraft(saved)
            setSave({ status: 'idle' })
            leave()
          }}
          onKeep={keepEditing}
        />
      )}
    </div>
  )
}

/** The document pane; while typing it trails the text slightly so a long file does not make the editor lag. */
function Rendered({ text, resolveImage, name }: { text: string; resolveImage?: Props['resolveImage']; name: string }) {
  const shown = useDeferredValue(text)
  return (
    <div className="md-pane">
      <article className="md-doc" aria-label={name} tabIndex={0}>
        <MarkdownBody text={shown} resolveImage={resolveImage} />
      </article>
    </div>
  )
}
