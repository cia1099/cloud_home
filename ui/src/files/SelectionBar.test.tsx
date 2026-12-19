import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { pluralKey, translate, type Locale } from '../i18n/locale'
import { I18nContext, type I18n } from '../i18n/useI18n'
import { SelectionBar } from './Toolbar'

const i18n = (locale: Locale): I18n => ({
  locale,
  setLocale: () => undefined,
  t: (key, params) => translate(locale, key, params),
  bytes: String,
  date: String, shortDate: String,
  tn: (base, n, params) => translate(locale, pluralKey(locale, base, n), { n, ...params }),
})

const render = (group: string | undefined, locale: Locale = 'en') =>
  renderToStaticMarkup(
    <I18nContext value={i18n(locale)}>
      <SelectionBar count={24} group={group} quiet={false} onClear={() => undefined}>
        <button type="button">Action</button>
      </SelectionBar>
    </I18nContext>,
  )

describe('the selection bar', () => {
  it('names the folder when Select All took everything in it', () => {
    expect(render('Documents')).toContain('24 selected · Documents')
    expect(render('資料', 'zh-Hant')).toContain(' · 資料')
  })
  it('shows the actions the page gives it', () => {
    expect(render(undefined)).toContain('Action')
  })
  it('shows only the count otherwise', () => {
    expect(render(undefined)).not.toContain('·')
  })
})
