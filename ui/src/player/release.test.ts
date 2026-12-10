import { describe, expect, it, vi } from 'vitest'
import { keepInPip, pauseOthers, releaseKept, releaseMedia, type MediaDocument } from './release'

const fake = (paused = false) => ({ paused, pause: vi.fn(), removeAttribute: vi.fn(), load: vi.fn() }) as unknown as HTMLMediaElement & { pause: ReturnType<typeof vi.fn>; removeAttribute: ReturnType<typeof vi.fn>; load: ReturnType<typeof vi.fn> }

describe('releaseMedia', () => {
  it('pauses, leaves Picture-in-Picture when it is the shown element, and frees the source', () => {
    const video = fake()
    const exit = vi.fn(() => Promise.resolve())
    releaseMedia(video, { pictureInPictureElement: video, exitPictureInPicture: exit, querySelectorAll: () => [] })
    expect(video.pause).toHaveBeenCalled()
    expect(exit).toHaveBeenCalledOnce()
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
    expect(video.load).toHaveBeenCalled()
  })

  it('leaves another element in Picture-in-Picture alone', () => {
    const exit = vi.fn(() => Promise.resolve())
    releaseMedia(fake(), { pictureInPictureElement: fake(), exitPictureInPicture: exit, querySelectorAll: () => [] })
    expect(exit).not.toHaveBeenCalled()
  })

  it('ignores a failing exit', async () => {
    const video = fake()
    const doc: MediaDocument = { pictureInPictureElement: video, exitPictureInPicture: () => Promise.reject(new Error('gone')), querySelectorAll: () => [] }
    expect(() => releaseMedia(video, doc)).not.toThrow()
    await Promise.resolve()
  })
})

describe('pauseOthers', () => {
  it('pauses the other playing elements and not the current one', () => {
    const current = fake()
    const playing = fake()
    const idle = fake(true)
    pauseOthers(current, { querySelectorAll: () => [current, playing, idle] })
    expect(playing.pause).toHaveBeenCalledOnce()
    expect(idle.pause).not.toHaveBeenCalled()
    expect(current.pause).not.toHaveBeenCalled()
  })
})

describe('keepInPip', () => {
  const none: MediaDocument = { querySelectorAll: () => [] }
  const pipVideo = () => {
    const listeners: Record<string, () => void> = {}
    const video = Object.assign(fake(), {
      remove: vi.fn(),
      controls: false,
      tabIndex: 0,
      style: { cssText: '' },
      setAttribute: vi.fn(),
      addEventListener: vi.fn((name: string, handler: () => void) => {
        listeners[name] = handler
      }),
    })
    return { video, listeners }
  }

  it('parks the element in the page and keeps it playing', () => {
    const { video } = pipVideo()
    const host = { appendChild: vi.fn() }
    keepInPip(video, host, none)
    expect(host.appendChild).toHaveBeenCalledWith(video)
    expect(video.pause).not.toHaveBeenCalled()
    releaseKept({ querySelectorAll: () => [] })
  })

  it('strips the player classes and makes the parked element invisible and inert, but still rendered', () => {
    const attrs = new Map<string, string>([['class', 'pl-video']])
    const video = Object.assign(fake(), {
      remove: vi.fn(),
      addEventListener: vi.fn(),
      controls: true,
      tabIndex: 0,
      style: { cssText: '' },
      removeAttribute: vi.fn((name: string) => attrs.delete(name)),
      setAttribute: vi.fn((name: string, value: string) => attrs.set(name, value)),
    })
    const host = { appendChild: vi.fn() }
    keepInPip(video, host, none)
    expect(attrs.has('class')).toBe(false)
    expect(attrs.get('aria-hidden')).toBe('true')
    expect(video.tabIndex).toBe(-1)
    expect(video.controls).toBe(false)
    for (const part of ['position:fixed', 'width:1px', 'height:1px', 'opacity:0', 'pointer-events:none']) expect(video.style.cssText).toContain(part)
    expect(video.style.cssText).not.toContain('display')
    expect(host.appendChild).toHaveBeenCalledWith(video)
    releaseKept(none)
  })

  it('releases it when the Picture-in-Picture window closes', () => {
    const { video, listeners } = pipVideo()
    keepInPip(video, { appendChild: vi.fn() }, none)
    listeners.leavepictureinpicture?.()
    expect(video.remove).toHaveBeenCalled()
    expect(video.pause).toHaveBeenCalled()
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
  })

  it('releases it, and leaves the window, when another player starts', () => {
    const { video } = pipVideo()
    const exit = vi.fn(() => Promise.resolve())
    keepInPip(video, { appendChild: vi.fn() }, none)
    releaseKept({ pictureInPictureElement: video, exitPictureInPicture: exit, querySelectorAll: () => [] })
    expect(video.pause).toHaveBeenCalled()
    expect(exit).toHaveBeenCalledOnce()
  })

  it('does nothing when nothing is parked', () => {
    expect(() => releaseKept({ querySelectorAll: () => [] })).not.toThrow()
  })

  it('a second parked element replaces the first', () => {
    const first = pipVideo()
    const second = pipVideo()
    keepInPip(first.video, { appendChild: vi.fn() }, none)
    keepInPip(second.video, { appendChild: vi.fn() }, none)
    expect(first.video.pause).toHaveBeenCalled()
    expect(second.video.pause).not.toHaveBeenCalled()
    releaseKept({ querySelectorAll: () => [] })
  })
})
