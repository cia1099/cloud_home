import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { pluralKey, translate, type Locale } from '../i18n/locale'
import { I18nContext, type I18n } from '../i18n/useI18n'
import { SeparatePanel } from './SeparatePanel'

const i18n = (locale: Locale): I18n => ({
  locale,
  setLocale: () => undefined,
  t: (key, params) => translate(locale, key, params),
  bytes: String,
  date: String,
  shortDate: String,
  tn: (base, n, params) => translate(locale, pluralKey(locale, base, n), { n, ...params }),
})

const files = [
  { name: 'trip.jpg', href: '/api/v1/files/a/download' },
  { name: 'notes.pdf', href: '/api/v1/files/b/download' },
]

describe('SeparatePanel', () => {
  it.each([
    ['en', 'Downloading 2 files'],
    ['zh-Hans', '正在下载 2 个文件'],
    ['zh-Hant', '正在下載 2 個檔案'],
  ] as const)('lists every file with its own button in %s', (locale, title) => {
    const html = renderToStaticMarkup(
      <I18nContext value={i18n(locale)}>
        <SeparatePanel files={files} onClose={() => undefined} />
      </I18nContext>,
    )
    expect(html).toContain(title)
    expect(html).toContain('trip.jpg')
    expect(html).toContain('notes.pdf')
    expect(html.match(/<button/g)).toHaveLength(3) // one per file and Done
  })
})
