import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const initializeApp = vi.fn(() => ({ name: '[DEFAULT]' }))
const getAnalytics = vi.fn(() => ({ kind: 'analytics' }))
const isSupported = vi.fn(async () => true)
// Records which @firebase/* SDK modules were actually evaluated (PERF-001).
const sdkLoads: string[] = []

vi.mock('@firebase/app', () => ({ initializeApp }))
vi.mock('@firebase/analytics', () => ({ getAnalytics, isSupported }))

// Hermetic: never depend on the developer's or CI's real Firebase env.
beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules()
  sdkLoads.length = 0
  vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', 'G-TEST')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('firebase module — boot-time side effects', () => {
  it('does NOT call initializeApp or getAnalytics on import', async () => {
    await import('./firebase')
    expect(initializeApp).not.toHaveBeenCalled()
    expect(getAnalytics).not.toHaveBeenCalled()
  })
})

describe('firebase module — SDK is deferred until consent (PERF-001)', () => {
  // Re-register the SDK mocks per test so their factories run (and record a
  // load) on the first import after vi.resetModules().
  beforeEach(() => {
    vi.doMock('@firebase/app', () => {
      sdkLoads.push('@firebase/app')
      return { initializeApp }
    })
    vi.doMock('@firebase/analytics', () => {
      sdkLoads.push('@firebase/analytics')
      return { getAnalytics, isSupported }
    })
  })

  it('does NOT load the @firebase/* SDK on import', async () => {
    await import('./firebase')
    expect(sdkLoads).toEqual([])
  })

  it('loads the SDK only when initAnalytics() runs', async () => {
    const mod = await import('./firebase')
    expect(sdkLoads).toEqual([])
    await mod.initAnalytics()
    expect(sdkLoads).toEqual(expect.arrayContaining(['@firebase/app', '@firebase/analytics']))
  })

  it('never loads the SDK when there is no measurementId', async () => {
    vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', '')
    const mod = await import('./firebase')
    await mod.initAnalytics()
    expect(sdkLoads).toEqual([])
  })

  it('does not call initializeApp when analytics is unsupported', async () => {
    isSupported.mockResolvedValueOnce(false)
    const mod = await import('./firebase')
    await mod.initAnalytics()
    expect(initializeApp).not.toHaveBeenCalled()
  })
})

describe('initAnalytics()', () => {
  it('calls getAnalytics exactly once on first call', async () => {
    const mod = await import('./firebase')
    await mod.initAnalytics()
    expect(getAnalytics).toHaveBeenCalledTimes(1)
  })

  it('is idempotent — calling twice still results in exactly one getAnalytics call', async () => {
    const mod = await import('./firebase')
    await mod.initAnalytics()
    await mod.initAnalytics()
    expect(getAnalytics).toHaveBeenCalledTimes(1)
  })

  it('returns null when measurementId is absent', async () => {
    vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', '')
    const mod = await import('./firebase')
    expect(await mod.initAnalytics()).toBeNull()
    expect(getAnalytics).not.toHaveBeenCalled()
  })

  it('returns null when isSupported() resolves false', async () => {
    isSupported.mockResolvedValueOnce(false)
    const mod = await import('./firebase')
    const result = await mod.initAnalytics()
    expect(result).toBeNull()
    expect(getAnalytics).not.toHaveBeenCalled()
  })

  it('returns an analytics object when isSupported() resolves true', async () => {
    const mod = await import('./firebase')
    const result = await mod.initAnalytics()
    expect(result).toEqual({ kind: 'analytics' })
  })
})

describe('isAnalyticsInitialized()', () => {
  it('returns false before initAnalytics is called', async () => {
    const mod = await import('./firebase')
    expect(mod.isAnalyticsInitialized()).toBe(false)
  })

  it('returns true after initAnalytics is called', async () => {
    const mod = await import('./firebase')
    await mod.initAnalytics()
    expect(mod.isAnalyticsInitialized()).toBe(true)
  })
})
