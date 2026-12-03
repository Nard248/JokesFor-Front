import { describe, it, expect, vi } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query'
import type { ReactNode } from 'react'

vi.mock('@/lib/api-adapter', () => ({
  moderationAdapter: {
    block: vi.fn().mockResolvedValue(undefined),
    myBlocks: vi.fn().mockResolvedValue([]),
  },
}))

import { useBlockUser } from './api'

describe('useBlockUser', () => {
  it('marks profiles stale without refetching the on-screen profile of the user just blocked (it now 404s)', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const profileFetch = vi.fn().mockResolvedValue({ id: 3450 })
    // An active observer, like CreatorProfilePage's.
    const observer = new QueryObserver(qc, { queryKey: ['creator-profile', 3450], queryFn: profileFetch })
    const unsubscribe = observer.subscribe(() => {})
    await waitFor(() => expect(profileFetch).toHaveBeenCalledTimes(1))

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    )
    const { result } = renderHook(() => useBlockUser(), { wrapper })
    await act(async () => {
      await result.current.mutateAsync({ id: 3450, name: 'Maya', username: '@mayaokafor' })
    })
    expect(qc.getQueryState(['creator-profile', 3450])?.isInvalidated).toBe(true)
    expect(profileFetch).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
})
