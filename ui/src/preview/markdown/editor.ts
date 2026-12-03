import { ApiError } from '../../api/client'

/** The backend's cap for a replaced file (`MAX_CONTENT_BYTES`). */
export const MAX_CONTENT_BYTES = 5 * 1024 * 1024

export const utf8Length = (text: string): number => new TextEncoder().encode(text).length

/** 412: somebody (or another tab) saved a newer version since this one was loaded. The file is untouched. */
export const isConflict = (error: unknown): boolean => error instanceof ApiError && error.code === 'PRECONDITION_FAILED'

/** True when the text may be sent: the server would answer 413 above the cap, so this is checked first. */
export const fitsLimit = (text: string): boolean => utf8Length(text) <= MAX_CONTENT_BYTES
