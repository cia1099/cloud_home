import { useCallback, useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { ApiError } from '../api/client'
import { publicMedia, type MediaApi } from '../api/media'
import { getPublicShare, publicDownloadUrl, type PublicShare } from '../api/shares'
import { AuthLayout } from '../auth/AuthLayout'
import { Icon } from '../components/Icon'
import { LoadError } from '../components/StateView'
import { useRemote } from '../data/useRemote'
import { FileGlyph } from '../files/FileGlyph'
import { useI18n } from '../i18n/useI18n'
import { Player } from '../player/Player'
import { LazyPdfViewer } from '../preview/LazyPdfViewer'
import { LazyMarkdownDocument } from '../preview/markdown/LazyMarkdownDocument'
import { mediaKind } from '../preview/model'

/** `/s/:token`: the page anyone with the link sees. No session, no shell; it has its own language switch. */
export function PublicSharePage() {
  const { t } = useI18n()
  const token = useParams().token ?? ''
  const load = useCallback((signal: AbortSignal) => getPublicShare(token, signal), [token])
  const { state, reload } = useRemote(load)
  const media = useMemo(() => publicMedia(token), [token])

  if (state.status === 'loading') {
    return (
      <AuthLayout>
        <div role="status" aria-label={t('loading')} className="centered-inline">
          <Icon name="spinner" size={32} className="spin" />
        </div>
      </AuthLayout>
    )
  }
  if (state.status === 'error') {
    const gone = state.error instanceof ApiError && state.error.code !== 'NETWORK' && state.error.status < 500
    return (
      <AuthLayout>
        {gone ? (
          <>
            <span className="statusmark err" aria-hidden="true"><Icon name="link" size={34} /></span>
            <h1>{t('public.gone.title')}</h1>
            <p className="sub">{t('public.gone.text')}</p>
          </>
        ) : (
          <LoadError error={state.error} onRetry={reload} />
        )}
      </AuthLayout>
    )
  }

  return <PublicShareView share={state.data} token={token} media={media} />
}

/** The share itself: the preview of a previewable file (images, video, audio, PDF, Markdown), the download button and the note. */
export function PublicShareView({ share, token, media }: { share: PublicShare; token: string; media: MediaApi }) {
  const { t, bytes } = useI18n()
  const kind = share.file_type === 'file' && share.can_download ? mediaKind(share) : null
  const src = publicDownloadUrl(token)
  return (
    <AuthLayout wide={kind !== null}>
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
          <FileGlyph item={{ id: '', name: share.name, file_type: share.file_type, mime_type: share.mime_type }} size={88} />
        </div>
      )}
      <h1>{share.name}</h1>
      <p className="sub">
        {t('public.shared_by', { name: share.shared_by })}
        {share.file_type === 'file' && ` · ${bytes(share.size_bytes)}`}
      </p>
      {share.file_type === 'file' &&
        (share.can_download ? (
          <a className="btn primary lg block" href={src} download>
            <Icon name="download" size={20} />
            {t('public.download')}
          </a>
        ) : (
          <span className="chip public-chip">{t('shared.view_only')}</span>
        ))}
      <p className="auth-foot">{t('public.note')}</p>
    </AuthLayout>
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
