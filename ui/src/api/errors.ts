import { ApiError } from './client'
import { en, type MessageKey } from '../i18n/messages/en'

function isMessageKey(key: string): key is MessageKey {
  return key in en
}

/** Maps an error `code` to its localized message key; unknown codes read as the generic error. */
export function codeKey(code: string): MessageKey {
  const key = `error.${code}`
  return isMessageKey(key) ? key : 'error.UNKNOWN'
}

/** Maps an API error (or a client-side `NETWORK`) to its localized message key. */
export function errorKey(error: unknown): MessageKey {
  return codeKey(error instanceof ApiError ? error.code : 'UNKNOWN')
}
