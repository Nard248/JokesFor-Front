import { afterEach, describe, expect, it, vi } from 'vitest'
import { getGoogleAuthUrl, GOOGLE_UNAVAILABLE_MSG } from './google-oauth'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('getGoogleAuthUrl', () => {
  // C-10: the error is shown verbatim on /login and /register, so it must be
  // user-facing copy, not the developer note about the missing env var.
  it('without a client id throws a plain-language message, not a developer note', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '')
    expect(() => getGoogleAuthUrl('/flow')).toThrow(GOOGLE_UNAVAILABLE_MSG)
    expect(GOOGLE_UNAVAILABLE_MSG).not.toMatch(/VITE_|\.env|CI/)
  })

  it('with a client id builds the consent URL', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'abc.apps.googleusercontent.com')
    const url = new URL(getGoogleAuthUrl())
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url.searchParams.get('client_id')).toBe('abc.apps.googleusercontent.com')
  })
})
