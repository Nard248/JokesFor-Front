/**
 * PERF-001: the Firebase SDK must not be downloaded during boot. useConsent is
 * the only caller of initAnalytics(), so exercise the REAL '@/lib/firebase'
 * through the hook and assert the @firebase/* modules are only evaluated after
 * an adult accepts analytics.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const sdkLoads: string[] = []
const getAnalytics = vi.fn(() => ({ kind: 'analytics' }))

const mockGetState = vi.fn(() => ({ user: null as { date_of_birth?: string | null } | null }))
vi.mock('@/features/auth/store', () => ({
  useAuthStore: Object.assign(vi.fn(() => ({ user: null })), { getState: mockGetState }),
}))

function adultDob(): string {
  const dob = new Date()
  dob.setFullYear(dob.getFullYear() - 25)
  return dob.toISOString().slice(0, 10)
}

async function loadHook() {
  const { useConsent } = await import('./useConsent')
  return renderHook(() => useConsent())
}

beforeEach(() => {
  localStorage.clear()
  sdkLoads.length = 0
  vi.clearAllMocks()
  vi.resetModules()
  vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', 'G-TEST')
  vi.doMock('@firebase/app', () => {
    sdkLoads.push('@firebase/app')
    return { initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })) }
  })
  vi.doMock('@firebase/analytics', () => {
    sdkLoads.push('@firebase/analytics')
    return { getAnalytics, isSupported: vi.fn(async () => true) }
  })
  mockGetState.mockReturnValue({ user: null })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('useConsent — Firebase SDK is loaded only after consent', () => {
  it('mounting the consent hook does not load the SDK', async () => {
    mockGetState.mockReturnValue({ user: { date_of_birth: adultDob() } })
    await loadHook()
    expect(sdkLoads).toEqual([])
  })

  it('rejecting never loads the SDK', async () => {
    mockGetState.mockReturnValue({ user: { date_of_birth: adultDob() } })
    const { result } = await loadHook()
    await act(async () => { result.current.reject() })
    expect(sdkLoads).toEqual([])
  })

  it('accepting as an anonymous visitor (no DOB) does not load the SDK', async () => {
    const { result } = await loadHook()
    await act(async () => { result.current.accept() })
    expect(sdkLoads).toEqual([])
  })

  it('accepting as an adult loads the SDK and initialises analytics', async () => {
    mockGetState.mockReturnValue({ user: { date_of_birth: adultDob() } })
    const { result } = await loadHook()
    expect(sdkLoads).toEqual([])
    await act(async () => { result.current.accept() })
    await vi.waitFor(() => expect(getAnalytics).toHaveBeenCalledTimes(1))
    expect(sdkLoads).toEqual(expect.arrayContaining(['@firebase/app', '@firebase/analytics']))
  })
})
