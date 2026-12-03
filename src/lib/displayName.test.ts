import { describe, it, expect } from 'vitest'
import { displayNameOf, handleOf } from './displayName'

describe('displayNameOf', () => {
  it('prefers the chosen display name over the first name', () => {
    expect(displayNameOf({ first_name: 'Maya' }, { display_name: 'Maya Okafor' })).toBe('Maya Okafor')
  })

  it('falls back to the first name when no display name is set', () => {
    expect(displayNameOf({ first_name: 'Maya' }, { display_name: '' })).toBe('Maya')
    expect(displayNameOf({ first_name: 'Maya' }, undefined)).toBe('Maya')
  })

  it('returns the fallback when neither is set, never the username or email', () => {
    const user = { first_name: '', username: 'ani@overnight.invalid', email: 'ani@overnight.invalid' }
    expect(displayNameOf(user, { display_name: '' })).toBe('there')
    expect(displayNameOf(user, null, '')).toBe('')
    expect(displayNameOf(null, null, 'You')).toBe('You')
  })

  it('ignores any value that looks like an email', () => {
    expect(displayNameOf({ first_name: 'ani@overnight.invalid' }, { display_name: 'x@y.z' })).toBe('there')
    expect(displayNameOf({ first_name: 'Ani' }, { display_name: 'ani@overnight.invalid' })).toBe('Ani')
  })

  it('ignores whitespace-only values and trims the result', () => {
    expect(displayNameOf({ first_name: '  Ani ' }, { display_name: '   ' })).toBe('Ani')
  })

  it('keeps non-Latin names', () => {
    expect(displayNameOf({ first_name: '' }, { display_name: 'Անի' })).toBe('Անի')
  })
})

describe('handleOf', () => {
  it('prefixes the stored handle with @', () => {
    expect(handleOf({ handle: 'punqueen' })).toBe('@punqueen')
    expect(handleOf({ handle: '@punqueen' })).toBe('@punqueen')
  })

  it('is empty when no handle is set', () => {
    expect(handleOf({ handle: null })).toBe('')
    expect(handleOf(undefined)).toBe('')
  })
})
