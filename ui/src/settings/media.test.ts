import { describe, expect, it } from 'vitest'
import { catalogs, LOCALES } from '../i18n/locale'
import { ACCESS_LABEL, SOURCE_LABEL, accessOf, featureLabel, formatLabel } from './media'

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
})
