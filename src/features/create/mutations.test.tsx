import { vi } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import React from 'react'
import { useCreateDraft, usePatchDraft, useSubmitDraft, useDeleteDraft } from './mutations'
import { createKeys } from './queries'
import { resetMockStore } from './mock'
import type { ContentDraft } from './types'

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  return { wrapper: Wrapper, qc }
}

beforeEach(() => {
  resetMockStore()
})

test('useCreateDraft().mutateAsync("oneliner") resolves a ContentDraft with format "oneliner" and status "draft"', async () => {
  const { wrapper } = makeWrapper()
  const { result } = renderHook(() => useCreateDraft(), { wrapper })

  let draft: ContentDraft | undefined
  await act(async () => {
    draft = await result.current.mutateAsync('oneliner')
  })

  expect(draft).toBeDefined()
  expect(draft!.format).toBe('oneliner')
  expect(draft!.status).toBe('draft')
  expect(typeof draft!.id).toBe('number')
})

test('useCreateDraft does NOT seed the detail cache, and refreshes the list (UXC-002)', async () => {
  const { wrapper, qc } = makeWrapper()
  const invalidate = vi.spyOn(qc, 'invalidateQueries')
  const { result } = renderHook(() => useCreateDraft(), { wrapper })

  let draft: ContentDraft | undefined
  await act(async () => {
    draft = await result.current.mutateAsync('oneliner')
  })

  // The empty create response must not become the detail entry: the editor
  // types into local state, so it would go stale and a same-session reopen
  // would render a blank draft.
  expect(qc.getQueryData<ContentDraft>(createKeys.drafts.detail(draft!.id))).toBeUndefined()
  expect(invalidate).toHaveBeenCalledWith({ queryKey: createKeys.drafts.list })
})

test('usePatchDraft invalidates the drafts list after a PATCH (UXC-002)', async () => {
  const { wrapper, qc } = makeWrapper()
  const invalidate = vi.spyOn(qc, 'invalidateQueries')
  const { result } = renderHook(() => usePatchDraft(1), { wrapper })

  await act(async () => {
    await result.current.mutateAsync({ setup: 'Changed' })
  })

  expect(invalidate).toHaveBeenCalledWith({ queryKey: createKeys.drafts.list, exact: true })
  expect(invalidate).toHaveBeenCalledWith({ queryKey: createKeys.drafts.detail(1) })
})

test('usePatchDraft optimistically updates the detail cache before settling', async () => {
  const { wrapper, qc } = makeWrapper()

  // Seed a detail entry in the query cache
  const seedDraft: ContentDraft = {
    id: 1,
    format: 'setup',
    status: 'draft',
    text: '',
    setup: 'Original setup',
    punchline: '',
    lines: null,
    themes: [],
    categories: [],
    cultures: [],
    ageRating: null,
    language: 'en',
    source: 'original',
    lastEditedAt: '2026-05-20T10:00:00Z',
    rejectionReason: '',
    likes: null,
    stats: null,
    media: [],
  }
  qc.setQueryData(createKeys.drafts.detail(1), seedDraft)

  const { result } = renderHook(() => usePatchDraft(1), { wrapper })

  // Start the mutation but don't await — check the optimistic update before settling
  let settled = false
  act(() => {
    result.current.mutateAsync({ setup: 'Optimistically updated' }).then(() => {
      settled = true
    })
  })

  // The cache should be updated optimistically (before the promise resolves)
  await waitFor(() => {
    const cached = qc.getQueryData<ContentDraft>(createKeys.drafts.detail(1))
    expect(cached?.setup).toBe('Optimistically updated')
  })

  // Wait for the mutation to finish
  await waitFor(() => expect(settled).toBe(true))
})

test('useSubmitDraft().mutateAsync(id) resolves without throwing', async () => {
  resetMockStore()
  const { wrapper } = makeWrapper()
  const { result } = renderHook(() => useSubmitDraft(), { wrapper })

  await act(async () => {
    // Draft id 1 exists in the seed store
    await expect(result.current.mutateAsync(1)).resolves.not.toThrow()
  })
})

test('useDeleteDraft().mutateAsync(id) resolves without throwing', async () => {
  resetMockStore()
  const { wrapper } = makeWrapper()
  const { result } = renderHook(() => useDeleteDraft(), { wrapper })

  await act(async () => {
    // Draft id 2 exists in the seed store
    await expect(result.current.mutateAsync(2)).resolves.not.toThrow()
  })
})

test('useDeleteDraft drops the deleted draft from the cache instead of refetching it (no 404 after delete)', async () => {
  resetMockStore()
  const { wrapper, qc } = makeWrapper()
  qc.setQueryData(createKeys.drafts.detail(2), { id: 2 })
  qc.setQueryData(createKeys.drafts.list, [{ id: 2 }])
  const invalidate = vi.spyOn(qc, 'invalidateQueries')
  const { result } = renderHook(() => useDeleteDraft(), { wrapper })

  await act(async () => {
    await result.current.mutateAsync(2)
  })

  expect(qc.getQueryState(createKeys.drafts.detail(2))).toBeUndefined()
  // Only the list is invalidated, never by a prefix that reaches the detail.
  expect(invalidate).toHaveBeenCalledWith({ queryKey: createKeys.drafts.list, exact: true })
  expect(qc.getQueryState(createKeys.drafts.list)?.isInvalidated).toBe(true)
})

describe('editor mutations run (and can fail) while offline (QA-003)', () => {
  afterEach(() => {
    onlineManager.setOnline(true)
  })

  test('useCreateDraft is not paused offline, so autosave can report and retry', async () => {
    onlineManager.setOnline(false)
    const { wrapper } = makeWrapper()
    const { result } = renderHook(() => useCreateDraft(), { wrapper })
    let draft: ContentDraft | undefined
    await act(async () => {
      draft = await result.current.mutateAsync('oneliner')
    })
    expect(draft?.format).toBe('oneliner')
    expect(result.current.isPaused).toBe(false)
  })

  test('useSubmitDraft and useDeleteDraft are not paused offline', async () => {
    onlineManager.setOnline(false)
    const { wrapper } = makeWrapper()
    const submit = renderHook(() => useSubmitDraft(), { wrapper })
    const del = renderHook(() => useDeleteDraft(), { wrapper })
    await act(async () => {
      await submit.result.current.mutateAsync(1)
      await del.result.current.mutateAsync(2)
    })
    await waitFor(() => expect(submit.result.current.isSuccess).toBe(true))
    await waitFor(() => expect(del.result.current.isSuccess).toBe(true))
  })
})
