import { describe, it, expect } from 'vitest'
import { isTimeoutError, retryOnceUnlessTimeout, queryClient } from './query-client'

describe('query retry policy (PERF-004)', () => {
  it('recognises axios timeouts', () => {
    expect(isTimeoutError({ code: 'ECONNABORTED' })).toBe(true)
    expect(isTimeoutError({ code: 'ETIMEDOUT' })).toBe(true)
    expect(isTimeoutError({ code: 'ERR_NETWORK' })).toBe(false)
    expect(isTimeoutError(null)).toBe(false)
  })

  it('never retries a timed-out request, so the error shows after one timeout, not two', () => {
    expect(retryOnceUnlessTimeout(0, { code: 'ECONNABORTED' })).toBe(false)
  })

  it('still retries other failures once', () => {
    expect(retryOnceUnlessTimeout(0, { response: { status: 500 } })).toBe(true)
    expect(retryOnceUnlessTimeout(1, { response: { status: 500 } })).toBe(false)
  })

  it('is the default for every query', () => {
    expect(queryClient.getDefaultOptions().queries?.retry).toBe(retryOnceUnlessTimeout)
  })
})
