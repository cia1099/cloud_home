/** All requests are relative to the page origin: a Vite proxy in development, the same binary in production. */
export const API_BASE = '/api/v1'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  /** The error body's fields besides `code` and `message` (e.g. the link proof of `OAUTH_EMAIL_UNVERIFIED_LINK`). */
  readonly extra: Readonly<Record<string, unknown>>

  constructor(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.extra = extra
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  /** A raw UTF-8 text body (file contents); mutually exclusive with `body`. */
  text?: string
  headers?: Record<string, string>
  signal?: AbortSignal
  /** For requests that carry the current password: a 401 means "wrong password", not "session ended". */
  keepSession?: boolean
  /** Administration endpoints use the shared admin password, not the session: a 401 there must not sign the user out. */
  adminPassword?: string
}

let language = 'en'

/** The UI's own selected language (`en`, `zh-Hans`, `zh-Hant`): sent as `Accept-Language` on every API request, so the server names places in it. */
export function setApiLanguage(next: string): void {
  language = next
}

export const acceptLanguage = (): string => language

let onUnauthorized: (() => void) | undefined

/** The session registers here so that any 401 returns the user to sign-in. */
export function setUnauthorizedHandler(handler: (() => void) | undefined): void {
  onUnauthorized = handler
}

let account: string | null = null
let lost = false
const accountListeners = new Set<() => void>()

/**
 * The account this tab shows, once known. Every request names it, so that the box refuses one that would act on the account
 * another tab signed in to meanwhile (the cookie is the browser's, not the tab's). Null while signed out.
 */
export function setApiAccount(id: string | null): void {
  account = id
  if (id !== null) lost = false
}

/** The browser is signed in to another account: this tab sends nothing more. */
export const accountLost = (): boolean => lost

export function onAccountChanged(listener: () => void): () => void {
  accountListeners.add(listener)
  return () => void accountListeners.delete(listener)
}

/** The header of every request with a session. Throws once the account is gone, so nothing is sent or retried. */
export function accountHeader(): Record<string, string> {
  if (lost) throw new ApiError(409, 'ACCOUNT_CHANGED', 'account changed')
  return account === null ? {} : { 'X-Account-Id': account }
}

/** Every answer's error code passes here, whichever way the request was made. */
export function reportErrorCode(code: string): void {
  if (code !== 'ACCOUNT_CHANGED' || lost) return
  lost = true
  accountListeners.forEach((listener) => listener())
}

/** For requests that cannot go through `api()` (XHR uploads): a 401 returns the user to sign-in too. */
export function reportUnauthorized(): void {
  onUnauthorized?.()
}

export function isErrorEnvelope(value: unknown): value is { error: { code: string; message: string } & Record<string, unknown> } {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false
  const error = (value as { error: unknown }).error
  return typeof error === 'object' && error !== null && typeof (error as { code?: unknown }).code === 'string'
}

/** Sends a JSON request and returns the `data` of the `{ data }` envelope. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, text, headers, signal, keepSession = false, adminPassword } = options
  const tab = accountHeader()
  let response: Response
  try {
    response = await fetch(API_BASE + path, {
      method,
      credentials: 'same-origin',
      signal,
      headers: {
        'Accept-Language': language,
        ...tab,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(text === undefined ? {} : { 'Content-Type': 'text/plain; charset=utf-8' }),
        ...headers,
        ...(adminPassword === undefined ? {} : { 'X-Admin-Password': adminPassword }),
      },
      body: text ?? (body === undefined ? undefined : JSON.stringify(body)),
    })
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw new ApiError(0, 'NETWORK', 'network error')
  }

  const payload: unknown = await response.json().catch(() => undefined)
  if (!response.ok) {
    if (response.status === 401 && !keepSession && adminPassword === undefined) onUnauthorized?.()
    if (isErrorEnvelope(payload)) {
      const { code, message, ...extra } = payload.error
      reportErrorCode(code)
      throw new ApiError(response.status, code, message, extra)
    }
    throw new ApiError(response.status, 'UNKNOWN', response.statusText)
  }
  if (typeof payload === 'object' && payload !== null && 'data' in payload) return (payload as { data: T }).data
  return undefined as T
}
