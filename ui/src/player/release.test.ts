import { describe, expect, it, vi } from 'vitest'
import { pauseOthers, releaseMedia, type MediaDocument } from './release'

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
