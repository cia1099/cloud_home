import { describe, expect, it } from 'vitest'
import { catalogs, LOCALES } from '../i18n/locale'
import { codeKey } from '../api/errors'
import type { Capabilities } from '../api/media'
import { ACCESS_LABEL, PHASE_LABEL, SOURCE_LABEL, accessOf, featureLabel, formatLabel, installing, shouldOffer } from './media'

const caps = (source: Capabilities['ffmpeg']['source'], install: Partial<Capabilities['install']> = {}): Capabilities => ({
  ffmpeg: { source, version: null, license: null, message: '' },
  formats: [],
  features: [],
  transcode_enabled: true,
  install: { available: true, phase: 'idle', version: '7', license: 'GPL', publisher: 'p', size_bytes: 1, last_error: null, message: '', ...install },
})

describe('media capabilities view', () => {
  it('reads what ffmpeg can do with a format', () => {
    expect(accessOf({ can_read: true, can_write: true })).toBe('both')
    expect(accessOf({ can_read: true, can_write: false })).toBe('read')
    expect(accessOf({ can_read: null, can_write: true })).toBe('write')
    expect(accessOf({ can_read: false, can_write: null })).toBe('none')
  })

  it('has a translation for every id the server reports, in every language', () => {
    const labels = [
      ...Object.values(ACCESS_LABEL),
      ...Object.values(SOURCE_LABEL),
      ...['video_posters', 'audio_covers', 'transcode_h264'].map(featureLabel),
      ...['h264', 'hevc', 'aac', 'mp3', 'mjpeg', 'hls', 'fmp4'].map(formatLabel),
    ]
    for (const label of labels) {
      expect(label).not.toBeNull()
      for (const locale of LOCALES) expect(catalogs[locale][label as keyof (typeof catalogs)[typeof locale]]).toBeTruthy()
    }
    expect(featureLabel('something_new')).toBeNull()
  })

  it('offers the install only when a build exists, nothing is running and the downloaded copy is not in use', () => {
    expect(shouldOffer(caps('none'))).toBe(true)
    expect(shouldOffer(caps('system'))).toBe(true)
    expect(shouldOffer(caps('none', { phase: 'failed', last_error: 'x' }))).toBe(true)
    expect(shouldOffer(caps('downloaded'))).toBe(false)
    expect(shouldOffer(caps('none', { available: false }))).toBe(false)
    expect(shouldOffer(caps('none', { phase: 'testing' }))).toBe(false)
  })

  it('tells a running install from an idle or failed one', () => {
    for (const phase of ['downloading', 'verifying', 'testing'] as const) {
      expect(installing(caps('none', { phase }).install)).toBe(true)
      expect(PHASE_LABEL[phase]).toBeTruthy()
    }
    expect(installing(caps('none').install)).toBe(false)
    expect(installing(caps('none', { phase: 'failed' }).install)).toBe(false)
  })

  it('has a plain message for every install and conversion error code, in every language', () => {
    const codes = ['FFMPEG_INSTALL_UNAVAILABLE', 'FFMPEG_INSTALL_IN_PROGRESS', 'FFMPEG_ALREADY_INSTALLED', 'TRANSCODE_DISABLED', 'TRANSCODE_NO_FFMPEG', 'TRANSCODE_CODEC_MISSING', 'TRANSCODE_BUSY', 'TRANSCODE_NOT_READY', 'TRANSCODE_FAILED']
    for (const code of codes) {
      const key = codeKey(code)
      expect(key).toBe(`error.${code}`)
      for (const locale of LOCALES) expect(catalogs[locale][key]).toBeTruthy()
    }
    expect(codeKey('SOMETHING_NEW')).toBe('error.UNKNOWN')
  })
})
