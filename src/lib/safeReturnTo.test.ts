import { describe, it, expect } from 'vitest'
import { safeReturnTo } from './safeReturnTo'

describe('safeReturnTo (D-06 / ONB-1: validated post-auth return path)', () => {
  it.each(['/explore', '/jokes/11442?x=1#y', '/', '/creators/3450', '/search?q=caf%C3%A9'])(
    'accepts the local path %s unchanged',
    (value) => {
      expect(safeReturnTo(value)).toBe(value)
    },
  )

  it.each([
    ['protocol-relative', '//evil.com'],
    ['slash-backslash', '/\\evil.com'],
    ['absolute URL', 'https://evil.com'],
    ['javascript scheme', 'javascript:alert(1)'],
    ['encoded protocol-relative', '%2F%2Fevil.com'],
    ['encoded slash after slash', '/%2F/evil.com'],
    ['encoded backslash', '/%5Cevil.com'],
    ['backslash anywhere', '/jokes\\evil'],
    ['control character', '/explore\n//evil.com'],
    ['encoded control character', '/explore%0A'],
    ['relative path', 'explore'],
    ['malformed encoding', '/bad%E0%A4%A'],
    ['login loop', '/login'],
    ['login loop with query', '/login?returnTo=/explore'],
    ['register loop', '/register/'],
    ['verify loop', '/verify-email?email=a@b.c'],
    ['google callback loop', '/auth/google/callback?code=x'],
  ])('rejects %s (%s)', (_label, value) => {
    expect(safeReturnTo(value)).toBeNull()
  })

  it.each([[''], [null], [undefined]])('rejects an empty value (%s)', (value) => {
    expect(safeReturnTo(value)).toBeNull()
  })
})
