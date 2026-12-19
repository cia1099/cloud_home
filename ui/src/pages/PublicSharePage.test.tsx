import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { publicMedia } from '../api/media'
import type { PublicShare } from '../api/shares'
import { translate } from '../i18n/locale'
import { I18nContext, type I18n } from '../i18n/useI18n'
import { PublicShareView } from './PublicSharePage'

// The player needs a browser (media element, matchMedia); here it only has to be given the right kind and source.
vi.mock('../player/Player', () => ({
  Player: ({ kind, src, embed }: { kind: string; src: string; embed: boolean }) => <div data-player={kind} data-src={src} data-embed={embed} />,
}))

const i18n: I18n = { locale: 'en', setLocale: () => undefined, t: (key, params) => translate('en', key, params), bytes: String, date: String, shortDate: String, tn: (base) => base }

const share = (name: string, mime_type: string | null, over: Partial<PublicShare> = {}): PublicShare => ({
  name,
  file_type: 'file',
  size_bytes: 10,
  mime_type,
  can_download: true,
  shared_by: 'Ann',
  ...over,
})

const render = (s: PublicShare) =>
  renderToStaticMarkup(
    <I18nContext value={i18n}>
      <PublicShareView share={s} token="tok" media={publicMedia('tok')} />
    </I18nContext>,
  )

const SRC = '/api/v1/public/shares/tok/download'

describe('PublicShareView', () => {
  it('shows an image itself and keeps the download button', () => {
    const html = render(share('cat.jpg', 'image/jpeg'))
    expect(html).toContain(`<img src="${SRC}" alt="cat.jpg"`)
    expect(html).toContain(`href="${SRC}"`)
  })

  it('shows a video and an audio player', () => {
    expect(render(share('a.mp4', 'video/mp4'))).toContain(`data-player="video" data-src="${SRC}"`)
    expect(render(share('a.mp3', 'audio/mpeg'))).toContain(`data-player="audio" data-src="${SRC}"`)
  })

  it('reserves the PDF and Markdown viewers', () => {
    expect(render(share('a.pdf', 'application/pdf'))).toContain('public-pdf')
    expect(render(share('a.md', 'text/markdown'))).toContain('public-md')
  })

  it('shows the file icon for other files, view-only shares and folders', () => {
    for (const s of [share('a.zip', 'application/zip'), share('cat.jpg', 'image/jpeg', { can_download: false }), share('Trips', null, { file_type: 'folder' })]) {
      const html = render(s)
      expect(html).toContain('public-file')
      expect(html).not.toContain('<img src=')
    }
  })
})
