import { describe, expect, it } from 'vitest'
import {
  baseName,
  clampTime,
  commandForKey,
  cueText,
  formatClock,
  formatLabel,
  initialTrack,
  isFinished,
  keyboardTrack,
  parseResume,
  probeMime,
  registerTap,
  shouldResume,
  staleKeys,
  stepSpeed,
  tapSeekTotal,
  tapZone,
  trackForLanguage,
  trackLabel,
} from './model'
import type { Subtitle } from '../api/files'

const key = (k: string) => commandForKey({ key: k, ctrlKey: false, altKey: false, metaKey: false })
const track = (id: string, lang: string | null, name = `m.${lang ?? 'x'}.srt`): Subtitle => ({ id, name, lang, format: 'srt' })

describe('player model', () => {
  it('formats the clock', () => {
    expect(formatClock(83.9)).toBe('1:23')
    expect(formatClock(3723)).toBe('1:02:03')
    expect(formatClock(Number.NaN)).toBe('0:00')
    expect(formatClock(-4)).toBe('0:00')
  })

  it('clamps seeks, also for an unknown duration', () => {
    expect(clampTime(-3, 100)).toBe(0)
    expect(clampTime(130, 100)).toBe(100)
    expect(clampTime(130, Number.NaN)).toBe(130)
  })

  it('steps speeds and stays at the ends', () => {
    expect(stepSpeed(1, 1)).toBe(1.25)
    expect(stepSpeed(1, -1)).toBe(0.75)
    expect(stepSpeed(2, 1)).toBe(2)
    expect(stepSpeed(0.5, -1)).toBe(0.5)
    expect(stepSpeed(1.1, 1)).toBe(1.25)
    expect(stepSpeed(1.1, -1)).toBe(1)
  })

  it('maps the shortcut table', () => {
    expect(key(' ')).toEqual({ type: 'toggle' })
    expect(key('k')).toEqual({ type: 'toggle' })
    expect(key('J')).toEqual({ type: 'seek', by: -10 })
    expect(key('ArrowRight')).toEqual({ type: 'seek', by: 5 })
    expect(key('ArrowUp')).toEqual({ type: 'volume', by: 5 })
    expect(key('7')).toEqual({ type: 'seekTo', fraction: 0.7 })
    expect(key('>')).toEqual({ type: 'speed', direction: 1 })
    expect(key('?')).toEqual({ type: 'help' })
    expect(key('x')).toBeNull()
    expect(commandForKey({ key: 'k', ctrlKey: true, altKey: false, metaKey: false })).toBeNull()
  })

  it('splits the frame into tap zones', () => {
    expect(tapZone(10, 300)).toBe('left')
    expect(tapZone(150, 300)).toBe('center')
    expect(tapZone(290, 300)).toBe('right')
    expect(tapZone(5, 0)).toBe('center')
  })

  it('accumulates taps on the same side within 400 ms', () => {
    const first = registerTap(null, 'right', 1000)
    expect(tapSeekTotal(first)).toBe(0)
    const second = registerTap(first, 'right', 1300)
    expect(tapSeekTotal(second)).toBe(10)
    const third = registerTap(second, 'right', 1600)
    expect(tapSeekTotal(third)).toBe(20)
    expect(registerTap(third, 'right', 2100).count).toBe(1)
    expect(registerTap(third, 'left', 1700).count).toBe(1)
  })

  it('resumes between 5 s and 10 s before the end; short songs never resume', () => {
    const at = (t: number, d: number) => ({ t, d, u: 0 })
    expect(shouldResume(at(4, 600), 'video')).toBe(false)
    expect(shouldResume(at(5, 600), 'video')).toBe(true)
    expect(shouldResume(at(590, 600), 'video')).toBe(true)
    expect(shouldResume(at(591, 600), 'video')).toBe(false)
    expect(shouldResume(at(100, 240), 'audio')).toBe(false)
    expect(shouldResume(at(100, 1200), 'audio')).toBe(true)
    expect(isFinished(595, 600)).toBe(true)
    expect(isFinished(100, 600)).toBe(false)
    expect(isFinished(5, 0)).toBe(false)
  })

  it('parses stored positions defensively', () => {
    expect(parseResume('{"t":12,"d":100,"u":5}')).toEqual({ t: 12, d: 100, u: 5 })
    expect(parseResume('{"t":"x"}')).toBeNull()
    expect(parseResume('nope')).toBeNull()
    expect(parseResume(null)).toBeNull()
  })

  it('drops the oldest entries beyond the cap', () => {
    const entries = [
      { key: 'a', u: 30 },
      { key: 'b', u: 10 },
      { key: 'c', u: 20 },
    ]
    expect(staleKeys(entries, 3)).toEqual([])
    expect(staleKeys(entries, 1)).toEqual(['b', 'c'])
  })

  it('labels subtitle tracks in their own language', () => {
    expect(trackLabel(track('1', 'en'))).toBe('English')
    expect(trackLabel(track('2', 'zh-Hans'))).toContain('简体')
    expect(trackLabel(track('3', 'zh-Hant'))).toContain('繁體')
    expect(trackLabel(track('4', null, 'movie.srt'))).toBe('movie.srt')
    expect(trackLabel(track('5', 'not a tag!!', 'movie.xx.srt'))).toBe('movie.xx.srt')
  })

  it('chooses tracks by language', () => {
    const tracks = [track('1', 'en'), track('2', 'zh-CN'), track('3', null)]
    expect(trackForLanguage(tracks, 'zh-Hans')?.id).toBe('2')
    expect(trackForLanguage(tracks, 'EN')?.id).toBe('1')
    expect(trackForLanguage(tracks, 'fr')).toBeNull()
    expect(initialTrack(tracks, null)).toBeNull()
    expect(initialTrack(tracks, 'off')).toBeNull()
    expect(initialTrack(tracks, 'zh-CN')?.id).toBe('2')
    expect(keyboardTrack(tracks, null, 'zh-Hans')?.id).toBe('2')
    expect(keyboardTrack(tracks, 'en', 'zh-Hans')?.id).toBe('1')
    expect(keyboardTrack(tracks, null, 'fr')?.id).toBe('1')
    expect(keyboardTrack([], null, 'en')).toBeNull()
  })

  it('reduces cues to plain text', () => {
    expect(cueText('<i>Hello</i> &amp; <b>bye</b>\nline two')).toBe('Hello & bye\nline two')
    expect(cueText('&lt;script&gt;')).toBe('<script>')
  })

  it('names formats and titles', () => {
    expect(formatLabel('movie.mkv')).toBe('MKV')
    expect(formatLabel('noext')).toBe('')
    expect(baseName('a.b.mp4')).toBe('a.b')
    expect(baseName('.hidden')).toBe('.hidden')
    expect(probeMime('application/octet-stream')).toBeNull()
    expect(probeMime(null)).toBeNull()
    expect(probeMime('video/mp4')).toBe('video/mp4')
  })
})
