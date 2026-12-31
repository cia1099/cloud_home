import { useCallback, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { ApiError } from '../api/client'
import { publicMedia, type MediaApi } from '../api/media'
import { getPublicShare, publicDownloadUrl, type PublicShare } from '../api/shares'
import { Icon } from '../components/Icon'
import { LoadError } from '../components/StateView'
import { useRemote } from '../data/useRemote'
import { FileGlyph } from '../files/FileGlyph'
import { useI18n } from '../i18n/useI18n'
import { PublicFrame } from '../shares/PublicFrame'
import { SharedFolderView } from '../shares/SharedFolderView'
import { publicSource } from '../shares/sources'
import { Player } from '../player/Player'
import { LazyPdfViewer } from '../preview/LazyPdfViewer'
import { LazyMarkdownDocument } from '../preview/markdown/LazyMarkdownDocument'
import { mediaKind } from '../preview/model'
import { usePageTitle } from '../shell/usePageTitle'

/** The link stopped working. */
function Gone() {
  const { t } = useI18n()
  usePageTitle(t('public.gone.title'))
  return (
    <>
      <span className="statusmark err" aria-hidden="true"><Icon name="link" size={34} /></span>
      <h1 tabIndex={-1}>{t('public.gone.title')}</h1>
      <p className="sub">{t('public.gone.text')}</p>
    </>
  )
}

/** `/s/:token/:folderId?`: the page anyone with the link sees. No session, no shell; the top bar has the language switch. */
export function PublicSharePage() {
  const { t } = useI18n()
  const { token = '', folderId = null } = useParams()
  const load = useCallback((signal: AbortSignal) => getPublicShare(token, signal), [token])
  const { state, reload } = useRemote(load)
  const media = useMemo(() => publicMedia(token), [token])
  const source = useMemo(() => publicSource(token), [token])
  const pathTo = useCallback((id: string | null) => `/s/${encodeURIComponent(token)}${id ? `/${encodeURIComponent(id)}` : ''}`, [token])
  const refused = state.status === 'error' && state.error instanceof ApiError && state.error.code !== 'NETWORK' && state.error.status < 500
  // A shared folder names the window itself, after the folder in view.
  usePageTitle(state.status === 'ready' && state.data.file_type !== 'folder' ? state.data.name : null)

  if (state.status === 'loading') {
    return (
      <PublicFrame>
        <div role="status" aria-label={t('loading')} className="centered-inline">
          <Icon name="spinner" size={32} className="spin" />
        </div>
      </PublicFrame>
    )
  }
  if (state.status === 'error') {
    return <PublicFrame>{refused ? <Gone /> : <LoadError error={state.error} onRetry={reload} />}</PublicFrame>
  }

  if (state.data.file_type === 'folder') {
    return <SharedFolderView source={source} folderId={folderId} pathTo={pathTo} who={t('sf.shared_by_folder', { name: state.data.shared_by })} gone={<PublicFrame><Gone /></PublicFrame>} />
  }
  return <PublicShareView share={state.data} token={token} media={media} />
}

/** A shared file: its preview when it has one (images, video, audio, PDF, Markdown), the download button and the note. */
export function PublicShareView({ share, token, media }: { share: PublicShare; token: string; media: MediaApi }) {
  const { t, bytes } = useI18n()
  const kind = mediaKind(share)
  const src = publicDownloadUrl(token)
  return (
    <PublicFrame wide={kind !== null}>
      {kind === 'video' || kind === 'audio' ? (
        <Player
          kind={kind}
          name={share.name}
          mime={share.mime_type}
          sizeBytes={share.size_bytes}
          src={src}
          downloadHref={src}
          userId="public"
          fileId={token}
          media={media}
          previous={null}
          next={null}
          onGo={() => undefined}
          autoStart={false}
          embed
        />
      ) : kind === 'image' ? (
        <PublicImage src={src} name={share.name} />
      ) : kind === 'pdf' ? (
        <div className="public-pdf">
          <LazyPdfViewer src={src} name={share.name} download={src} />
        </div>
      ) : kind === 'markdown' ? (
        <div className="public-md">
          <LazyMarkdownDocument id={token} name={share.name} sizeBytes={share.size_bytes} src={src} download={src} />
        </div>
      ) : (
        <div className="public-file">
          <FileGlyph item={{ id: '', name: share.name, file_type: 'file', mime_type: share.mime_type }} size={88} />
        </div>
      )}
      <h1>{share.name}</h1>
      <p className="sub">
        {t('public.shared_by', { name: share.shared_by })}
        {` · ${bytes(share.size_bytes)}`}
      </p>
      <a className="btn primary lg block" href={src} download>
        <Icon name="download" size={20} />
        {t('public.download')}
      </a>
      <p className="auth-foot">{t('public.note')}</p>
    </PublicFrame>
  )
}

/** The picture itself; when the browser cannot show it, the file icon stands in and the download button stays. */
function PublicImage({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false)
  if (failed) {
    return (
      <div className="public-file">
        <FileGlyph item={{ id: '', name, file_type: 'file', mime_type: null }} size={88} />
      </div>
    )
  }
  return (
    <div className="public-img">
      <img src={src} alt={name} draggable={false} onError={() => setFailed(true)} />
    </div>
  )
}
