// Screenshots / recordings are only written when E2E_MEDIA_DIR is set (scripts/e2e_ui.sh --media),
// so a normal run leaves the tracked media files alone.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Page } from 'playwright-core'

export const MEDIA_DIR = process.env.E2E_MEDIA_DIR ?? ''

/** `sub` puts the picture in a folder below the media directory (one per requirement). */
export async function shot(page: Page, name: string, sub = ''): Promise<void> {
  if (!MEDIA_DIR) return
  const dir = join(MEDIA_DIR, sub)
  mkdirSync(dir, { recursive: true })
  await page.waitForTimeout(700) // let dialog / panel transitions and thumbnails finish
  await page.screenshot({ path: join(dir, `${name}.png`) })
}

/** A picture of one element (a group of a long page), written like `shot`; the window is made as tall as the element ends. */
export async function shotElement(target: Locator, name: string, sub = ''): Promise<void> {
  if (!MEDIA_DIR) return
  const dir = join(MEDIA_DIR, sub)
  mkdirSync(dir, { recursive: true })
  const page = target.page()
  const size = page.viewportSize()!
  const box = (await target.boundingBox())!
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, Math.ceil(box.y + box.height) + 24) }) // the app scrolls inside its window: make the window as tall as the element
  await page.waitForTimeout(700)
  await target.screenshot({ path: join(dir, `${name}.png`) })
}

/** A 30 s test video with sound, so the player has something to play. */
export function clip(dir: string, name: string, color: string, tone: number): Buffer {
  const out = join(dir, name)
  const run = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=320x180:d=30:r=10`, '-f', 'lavfi', '-i', `sine=f=${tone}:d=30`, '-c:v', 'libvpx', '-b:v', '100k', '-c:a', 'libopus', '-shortest', out])
  if (run.status !== 0) throw new Error('ffmpeg failed: ' + run.stderr)
  return readFileSync(out)
}
