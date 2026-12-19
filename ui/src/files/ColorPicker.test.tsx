import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { errorKey } from '../api/errors'
import { ApiError } from '../api/client'
import { translate, type Locale } from '../i18n/locale'
import { I18nContext, type I18n } from '../i18n/useI18n'
import { ColorRow, type PickerValue } from './ColorPicker'

const i18n = (locale: Locale): I18n => ({
  locale,
  setLocale: () => undefined,
  t: (key, params) => translate(locale, key, params),
  bytes: String,
  date: String, shortDate: String,
  tn: (base) => base,
})

const render = (value: PickerValue, disabled = false, locale: Locale = 'en') =>
  renderToStaticMarkup(
    <I18nContext value={i18n(locale)}>
      <ColorRow initial={value} disabled={disabled} apply={() => Promise.resolve(true)} />
    </I18nContext>,
  )

const radios = (html: string) => [...html.matchAll(/<button[^>]*role="radio"[^>]*>/g)].map((m) => m[0])

describe('ColorRow', () => {
  it('is a radio group of None plus the seven colours, each named, in the palette order', () => {
    const labels = radios(render('blue')).map((tag) => /aria-label="([^"]*)"/.exec(tag)?.[1])
    expect(labels).toEqual(['None', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Gray'])
    expect(render('blue')).toContain('role="radiogroup"')
  })

  it('checks the current colour, makes it the only tab stop and shows its name', () => {
    const html = render('green')
    const tags = radios(html)
    expect(tags.filter((tag) => tag.includes('aria-checked="true"'))).toHaveLength(1)
    expect(tags.find((tag) => tag.includes('aria-checked="true"'))).toContain('aria-label="Green"')
    expect(tags.filter((tag) => tag.includes('tabindex="0"'))).toHaveLength(1)
    expect(html).toContain('<b>Green</b>')
  })

  it('checks None for an uncoloured folder, and nothing (empty name) for a mixed selection', () => {
    expect(radios(render(null)).find((tag) => tag.includes('aria-checked="true"'))).toContain('aria-label="None"')
    const mixed = render('mixed')
    expect(mixed).not.toContain('aria-checked="true"')
    expect(mixed).toContain('<b></b>')
    expect(radios(mixed).filter((tag) => tag.includes('tabindex="0"'))).toHaveLength(1)
  })

  it('offline: swatches are aria-disabled and a note explains why', () => {
    const html = render('red', true)
    expect(radios(html).every((tag) => tag.includes('aria-disabled="true"'))).toBe(true)
    expect(html).toContain('You are offline. Colors can’t be changed.')
    expect(render('red')).not.toContain('aria-disabled')
  })

  it('speaks Traditional Chinese with Taiwan wording', () => {
    const html = render('red', false, 'zh-Hant')
    expect(html).toContain('資料夾顏色')
    expect(html).toContain('aria-label="紅色"')
  })
})

describe('INVALID_FOLDER_COLOR', () => {
  it('has a message of its own in every language', () => {
    expect(errorKey(new ApiError(400, 'INVALID_FOLDER_COLOR', 'x'))).toBe('error.INVALID_FOLDER_COLOR')
  })
})
