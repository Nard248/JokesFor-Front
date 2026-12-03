/**
 * Saved-jokes hooks (UXR-003 / QA-007 / SWARM-006): saved state comes from
 * the server, a duplicate save is success, and unsave deletes the saved row.
 */
import * as React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, waitFor, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// Talk to a "real" API (not the in-memory mocks) for the whole file.
vi.hoisted(() => {
  vi.stubEnv('VITE_API_URL', 'http://api.test/api/v1')
  vi.stubEnv('VITE_USE_MOCKS', 'false')
})

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn() }))
vi.mock('@/lib/axios', () => ({ api: http }))
vi.mock('@/features/communities/api', () => ({ refreshCommunitiesAfterSignal: vi.fn() }))

import {
  useSavedJokeIndex,
  useSavedJokePages,
  useSavedJokeFor,
  useSaveJoke,
  useUnsaveJoke,
  isAlreadySavedError,
  indexSavedRows,
  savedJokeKeys,
} from './api'
import type { SavedJoke } from '@/lib/api'

const row = (id: number, jokeId: number, collection: number | null = null) =>
  ({ id, joke: { id: jokeId }, collection, note: null, saved_at: '2026-12-01T00:00:00Z' }) as unknown as SavedJoke

const page = (results: SavedJoke[]) => ({ data: { count: results.length, next: null, previous: null, results } })

const alreadySaved = {
  isAxiosError: true,
  response: { status: 400, data: { joke: ['This joke is already saved without a collection.'] } },
}

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  return { qc, wrapper }
}

beforeEach(() => vi.clearAllMocks())

describe('indexSavedRows', () => {
  it('maps joke id to saved-row id and prefers the library row', () => {
    expect(indexSavedRows([row(5, 42, 9), row(6, 42, null), row(7, 43, 9)])).toEqual({ 42: 6, 43: 7 })
  })
})

describe('isAlreadySavedError', () => {
  it('recognises the duplicate-save 400 only', () => {
    expect(isAlreadySavedError(alreadySaved)).toBe(true)
    expect(isAlreadySavedError({ response: { status: 400, data: { joke: ['Invalid pk'] } } })).toBe(false)
    expect(isAlreadySavedError({ response: { status: 500 } })).toBe(false)
    expect(isAlreadySavedError(undefined)).toBe(false)
  })
})

describe('useSavedJokeIndex', () => {
  it('reads the first 100 saves once signed in', async () => {
    http.get.mockResolvedValue(page([row(6, 42), row(7, 43)]))
    const { wrapper } = setup()
    const { result } = renderHook(() => useSavedJokeIndex(true), { wrapper })
    await waitFor(() => expect(result.current.data).toEqual({ 42: 6, 43: 7 }))
    expect(http.get).toHaveBeenCalledWith('/saved-jokes/', { params: { page_size: 100 } })
  })

  it('sends nothing when signed out', () => {
    const { wrapper } = setup()
    renderHook(() => useSavedJokeIndex(false), { wrapper })
    expect(http.get).not.toHaveBeenCalled()
  })
})

describe('useSavedJokeFor', () => {
  it('asks for one joke and filters client-side (older APIs ignore ?joke=)', async () => {
    http.get.mockResolvedValue(page([row(1, 99), row(6, 42)]))
    const { wrapper } = setup()
    const { result } = renderHook(() => useSavedJokeFor(42, true), { wrapper })
    await waitFor(() => expect(result.current.data).toBe(6))
    expect(http.get).toHaveBeenCalledWith('/saved-jokes/', { params: { joke: 42, page_size: 100 } })
  })

  it('is null when the joke is not saved', async () => {
    http.get.mockResolvedValue(page([row(1, 99)]))
    const { wrapper } = setup()
    const { result } = renderHook(() => useSavedJokeFor(42, true), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toBeNull()
  })
})

describe('useSaveJoke', () => {
  it('treats "already saved" as success', async () => {
    http.post.mockRejectedValue(alreadySaved)
    const { wrapper } = setup()
    const { result } = renderHook(() => useSaveJoke(), { wrapper })
    const onError = vi.fn()
    const onSuccess = vi.fn()
    act(() => result.current.mutate({ jokeId: 42 }, { onError, onSuccess }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(onError).not.toHaveBeenCalled()
  })

  it('still fails on other errors', async () => {
    http.post.mockRejectedValue({ response: { status: 500 } })
    const { wrapper } = setup()
    const { result } = renderHook(() => useSaveJoke(), { wrapper })
    const onError = vi.fn()
    act(() => result.current.mutate({ jokeId: 42 }, { onError }))
    await waitFor(() => expect(onError).toHaveBeenCalled())
  })

  it('records the new saved row in the saved-state caches', async () => {
    http.post.mockResolvedValue({ data: row(8, 42) })
    const { qc, wrapper } = setup()
    qc.setQueryData(savedJokeKeys.index(), { 43: 7 })
    const { result } = renderHook(() => useSaveJoke(), { wrapper })
    await act(() => result.current.mutateAsync({ jokeId: 42 }))
    expect(qc.getQueryData(savedJokeKeys.index())).toEqual({ 43: 7, 42: 8 })
    expect(qc.getQueryData(savedJokeKeys.forJoke(42))).toBe(8)
  })
})

describe('useUnsaveJoke', () => {
  it('sends DELETE /saved-jokes/<rowId>/ and drops the row from the saved-state caches', async () => {
    let resolveDelete: () => void = () => {}
    http.delete.mockReturnValue(new Promise<void>((r) => { resolveDelete = r }))
    const { qc, wrapper } = setup()
    qc.setQueryData(savedJokeKeys.index(), { 42: 6, 43: 7 })
    qc.setQueryData(savedJokeKeys.forJoke(42), 6)
    const { result } = renderHook(() => useUnsaveJoke(), { wrapper })
    act(() => result.current.mutate(6))
    await waitFor(() => expect(http.delete).toHaveBeenCalledWith('/saved-jokes/6/'))
    expect(qc.getQueryData(savedJokeKeys.index())).toEqual({ 43: 7 })
    expect(qc.getQueryData(savedJokeKeys.forJoke(42))).toBeNull()
    resolveDelete()
  })

  it('restores the saved state when the delete fails', async () => {
    http.delete.mockRejectedValue({ response: { status: 500 } })
    const { qc, wrapper } = setup()
    qc.setQueryData(savedJokeKeys.index(), { 42: 6 })
    qc.setQueryData(savedJokeKeys.forJoke(42), 6)
    const { result } = renderHook(() => useUnsaveJoke(), { wrapper })
    const onError = vi.fn()
    act(() => result.current.mutate(6, { onError }))
    await waitFor(() => expect(onError).toHaveBeenCalled())
    expect(qc.getQueryData(savedJokeKeys.index())).toEqual({ 42: 6 })
    expect(qc.getQueryData(savedJokeKeys.forJoke(42))).toBe(6)
  })
})

describe('useSavedJokePages (the Saved page)', () => {
  it('asks for 100 saves per page and loads the next page on demand', async () => {
    http.get
      .mockResolvedValueOnce({ data: { count: 101, next: 'http://api.test/api/v1/saved-jokes/?page=2', previous: null, results: [row(1, 10)] } })
      .mockResolvedValueOnce({ data: { count: 101, next: null, previous: null, results: [row(2, 20)] } })
    const { wrapper } = setup()
    const { result } = renderHook(() => useSavedJokePages(true), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(http.get).toHaveBeenCalledWith('/saved-jokes/', { params: { page: 1, page_size: 100 } })
    expect(result.current.hasNextPage).toBe(true)
    await act(() => result.current.fetchNextPage())
    expect(http.get).toHaveBeenLastCalledWith('/saved-jokes/', { params: { page: 2, page_size: 100 } })
    await waitFor(() => expect(result.current.data?.pages.flatMap((p) => p.results).map((r) => r.id)).toEqual([1, 2]))
    expect(result.current.hasNextPage).toBe(false)
  })

  it('sends nothing when signed out', () => {
    const { wrapper } = setup()
    renderHook(() => useSavedJokePages(false), { wrapper })
    expect(http.get).not.toHaveBeenCalled()
  })
})
