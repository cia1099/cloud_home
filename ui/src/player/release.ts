/** The browser calls that end a media element's life (R-088): a detached element keeps playing, so it is stopped explicitly. */
export interface MediaDocument {
  pictureInPictureElement?: Element | null
  exitPictureInPicture?: () => Promise<void>
  querySelectorAll: (selector: string) => ArrayLike<HTMLMediaElement>
}

/** Pauses the element, leaves Picture-in-Picture when it is the one shown there, and frees its network and decoder. */
export function releaseMedia(element: HTMLMediaElement, doc: MediaDocument = document): void {
  element.pause()
  if (doc.pictureInPictureElement === element) void doc.exitPictureInPicture?.().catch(() => undefined)
  element.removeAttribute('src')
  element.load()
}

/** The element that keeps playing in a Picture-in-Picture window after its preview was closed (R-088). */
let kept: HTMLMediaElement | null = null

/**
 * Parks a video that is in Picture-in-Picture so the preview around it can close and the folder behind stays usable:
 * it keeps playing in the window and is released as soon as the window closes or another player starts.
 */
export function keepInPip(element: HTMLMediaElement, host: Pick<Node, 'appendChild'> = document.body, doc: MediaDocument = document): void {
  releaseKept(doc)
  kept = element
  host.appendChild(element)
  element.addEventListener(
    'leavepictureinpicture',
    () => {
      if (kept === element) kept = null
      element.remove()
      releaseMedia(element, doc)
    },
    { once: true },
  )
}

/** Stops the parked Picture-in-Picture video, if any: a new player is starting, so only one media plays. */
export function releaseKept(doc: MediaDocument = document): void {
  const element = kept
  kept = null
  if (!element) return
  element.remove()
  releaseMedia(element, doc)
}

/** Only one media element plays at a time: pauses every other playing one on the page. */
export function pauseOthers(current: HTMLMediaElement, doc: MediaDocument = document): void {
  for (const other of Array.from(doc.querySelectorAll('video, audio'))) if (other !== current && !other.paused) other.pause()
}
