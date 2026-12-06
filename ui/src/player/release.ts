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

/** Only one media element plays at a time: pauses every other playing one on the page. */
export function pauseOthers(current: HTMLMediaElement, doc: MediaDocument = document): void {
  for (const other of Array.from(doc.querySelectorAll('video, audio'))) if (other !== current && !other.paused) other.pause()
}
