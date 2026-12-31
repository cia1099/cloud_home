import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { googleProofFailure } from './googleSignIn'

const keyOf = (cause: unknown) => googleProofFailure(cause, 'box.test').key

describe('a refused proof of a Google sign-in (R-129)', () => {
  it.each([
    [new ApiError(403, 'GOOGLE_ACCOUNT_MISMATCH', ''), 'error.GOOGLE_ACCOUNT_MISMATCH'],
    [new ApiError(403, 'REAUTH_REQUIRED', ''), 'methods.reauth.google_old'],
    // Never "the password is not right": no password was asked for.
    [new ApiError(401, 'UNAUTHORIZED', ''), 'methods.reauth.google_failed'],
    [new ApiError(404, 'NOT_FOUND', ''), 'methods.reauth.google_off'],
    [new ApiError(503, 'SIGNIN_UNAVAILABLE', ''), 'methods.reauth.google_off'],
    [new ApiError(0, 'NETWORK', ''), 'error.NETWORK'],
    [{ code: 'auth/popup-blocked' }, 'oauth.err.popup_blocked'],
    // The general Firebase message advises to use the password.
    [{ code: 'auth/something-new' }, 'methods.reauth.google_failed'],
  ])('%o reads as %s', (cause, key) => {
    expect(keyOf(cause)).toBe(key)
  })
})
