import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { I18nContext, type I18n } from '../i18n/useI18n'
import { translate } from '../i18n/locale'
import { ToastContext } from '../toast/useToast'
import { inChatBrowser } from './inApp'
import { InAppNote } from './InAppNote'
import { ResetDone } from './ResetPage'

const i18n: I18n = {
  locale: 'en',
  setLocale: () => undefined,
  t: (key, params) => translate('en', key, params),
  bytes: String,
  date: String, shortDate: String,
  tn: () => '',
}

function render(element: ReactElement): string {
  return renderToStaticMarkup(createElement(I18nContext, { value: i18n }, createElement(ToastContext, { value: () => undefined }, createElement(StaticRouter, { location: '/reset/abc' }, element))))
}

function browser(extra: Record<string, unknown>): void {
  vi.stubGlobal('window', { location: { href: 'https://box.example/reset/abc', origin: 'https://box.example' }, ...extra })
}

afterEach(() => vi.unstubAllGlobals())

describe('inChatBrowser', () => {
  it('is true only with the Telegram bridge present', () => {
    browser({ TelegramWebviewProxy: {} })
    expect(inChatBrowser()).toBe(true)
    browser({ navigator: { userAgent: 'Mozilla/5.0 Telegram' } })
    expect(inChatBrowser()).toBe(false)
  })
})

describe('in-app note on the reset form', () => {
  it('shows open and copy actions inside the chat browser', () => {
    browser({ TelegramWebviewProxy: {} })
    const html = render(createElement(InAppNote, { url: 'https://box.example/reset/abc' }))
    expect(html).toContain('Open in Browser')
    expect(html).toContain('Copy Link')
    expect(html).toContain('href="https://box.example/reset/abc"')
    expect(html).toContain('target="_blank"')
  })
  it('renders nothing in an ordinary browser', () => {
    browser({})
    expect(render(createElement(InAppNote, { url: 'https://box.example/reset/abc' }))).toBe('')
  })
})

describe('in-app note on the done page', () => {
  it('points at the sign-in page, not the used-up reset link', () => {
    browser({ TelegramWebviewProxy: {} })
    const html = render(createElement(ResetDone))
    expect(html).toContain('Open in Browser')
    expect(html).toContain('href="https://box.example/signin"')
    expect(html).not.toContain('/reset/abc')
  })
  it('is unchanged in an ordinary browser, with Sign in leading to /signin', () => {
    browser({})
    const html = render(createElement(ResetDone))
    expect(html).not.toContain('Open in Browser')
    expect(html).toContain('href="/signin"')
  })
})
