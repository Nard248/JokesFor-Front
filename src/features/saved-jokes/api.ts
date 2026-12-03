import { refreshCommunitiesAfterSignal } from '@/features/communities/api'
import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { savedJokesAdapter } from '@/lib/api-adapter'
import { api } from '@/lib/axios'
import type { PaginatedResponse, SavedJoke } from '@/lib/api'
import { favoriteKeys } from '@/features/favorites'
import { profileKeys } from '@/features/profile'
import { collectionKeys } from '@/features/collections'

export const savedJokeKeys = {
  all: ['saved-jokes'] as const,
  list: () => [...savedJokeKeys.all, 'list'] as const,
  /** The Saved page: every save, 100 per page, with Load more. */
  pages: () => [...savedJokeKeys.all, 'pages'] as const,
  /** joke id -> saved-row id for the reader's most recent saves (cards). */
  index: () => [...savedJokeKeys.all, 'index'] as const,
  /** Saved-row id for one joke, or null (joke detail). */
  forJoke: (jokeId: number) => [...savedJokeKeys.all, 'joke', jokeId] as const,
}

/** joke id -> saved-row id. */
export type SavedJokeIndex = Record<number, number>

// Mirrors the adapter's switch: without a real API the mock list stands in.
const mocksEnabled = () => !import.meta.env.VITE_API_URL || import.meta.env.VITE_USE_MOCKS === 'true'

const INDEX_PAGE_SIZE = 100

function fetchSavedRows(params: { page_size: number; joke?: number }): Promise<SavedJoke[]> {
  if (mocksEnabled()) return savedJokesAdapter.list().then((page) => page.results)
  return api
    .get<PaginatedResponse<SavedJoke>>('/saved-jokes/', { params })
    .then((r) => r.data.results)
}

/**
 * Index rows by joke id. A joke can be saved in several collections; the
 * library row (no collection) wins, so unsaving removes the library save.
 * Always filtered client-side by joke id: older APIs ignore `?joke=` and
 * `page_size`, which only makes the index cover fewer saves.
 */
export function indexSavedRows(rows: SavedJoke[]): SavedJokeIndex {
  const index: SavedJokeIndex = {}
  for (const row of rows) {
    const jokeId = row.joke?.id
    if (typeof jokeId !== 'number') continue
    if (index[jokeId] === undefined || !row.collection) index[jokeId] = row.id
  }
  return index
}

/** Saved state for cards: one request per session, shared by every card. */
export function useSavedJokeIndex(enabled: boolean) {
  return useQuery({
    queryKey: savedJokeKeys.index(),
    queryFn: () => fetchSavedRows({ page_size: INDEX_PAGE_SIZE }).then(indexSavedRows),
    enabled,
    staleTime: 1000 * 60 * 5,
  })
}

/** Saved state for one joke (detail page): the saved-row id, or null. */
export function useSavedJokeFor(jokeId: number, enabled: boolean) {
  return useQuery({
    queryKey: savedJokeKeys.forJoke(jokeId),
    queryFn: () =>
      fetchSavedRows({ joke: jokeId, page_size: INDEX_PAGE_SIZE }).then(
        (rows) => indexSavedRows(rows)[jokeId] ?? null,
      ),
    enabled: enabled && Number.isFinite(jokeId),
    staleTime: 1000 * 60 * 5,
  })
}

/**
 * The API answers a duplicate save with 400 {"joke": ["This joke is already
 * saved …"]}. The joke IS saved, so callers treat it as success.
 */
export function isAlreadySavedError(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response
  if (response?.status !== 400) return false
  const messages = (response.data as { joke?: unknown } | undefined)?.joke
  const text = Array.isArray(messages) ? messages.join(' ') : String(messages ?? '')
  return /already saved/i.test(text)
}

export function useSavedJokes() {
  return useQuery({
    queryKey: savedJokeKeys.list(),
    queryFn: () => savedJokesAdapter.list(),
    staleTime: 1000 * 60 * 5,
  })
}

/** Page size for the Saved page (the API caps page_size at 100; an API that
 *  ignores it pages by its default and Load more still walks `next`). */
export const SAVED_PAGE_SIZE = 100

/**
 * Every save for the Saved page, paged. Off while signed out, so an anonymous
 * visitor never sends a request that can only 401.
 */
export function useSavedJokePages(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: savedJokeKeys.pages(),
    queryFn: ({ pageParam }): Promise<PaginatedResponse<SavedJoke>> =>
      mocksEnabled()
        ? savedJokesAdapter.list()
        : api
            .get<PaginatedResponse<SavedJoke>>('/saved-jokes/', { params: { page: pageParam, page_size: SAVED_PAGE_SIZE } })
            .then((r) => r.data),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.next ? all.length + 1 : undefined),
    enabled,
    staleTime: 1000 * 60 * 5,
  })
}

export function useSaveJoke() {
  const queryClient = useQueryClient()
  return useMutation({
    // A duplicate save resolves to null: the joke is already saved, which is
    // what the reader asked for, so it is not an error.
    mutationFn: ({ jokeId, collectionId, note }: { jokeId: number; collectionId?: number | null; note?: string }) =>
      savedJokesAdapter.save(jokeId, collectionId, note).catch((error: unknown) => {
        if (isAlreadySavedError(error)) return null
        throw error
      }),
    onSuccess: (row, { jokeId, collectionId }) => {
      // Show the new saved state at once; the invalidation below confirms it.
      if (row && !collectionId) {
        queryClient.setQueryData<SavedJokeIndex>(savedJokeKeys.index(), (old) => (old ? { ...old, [jokeId]: row.id } : old))
        queryClient.setQueryData(savedJokeKeys.forJoke(jokeId), row.id)
      }
      // Cascade invalidation: saving a joke affects multiple data sources
      queryClient.invalidateQueries({ queryKey: savedJokeKeys.all })
      queryClient.invalidateQueries({ queryKey: collectionKeys.all })
      queryClient.invalidateQueries({ queryKey: favoriteKeys.all })
      queryClient.invalidateQueries({ queryKey: profileKeys.all })
      // A laugh or save is a community signal: refresh formation state and affinity.
      refreshCommunitiesAfterSignal(queryClient)
    },
  })
}

export function useUnsaveJoke() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (savedJokeId: number) => savedJokesAdapter.unsave(savedJokeId),
    // Optimistic update: remove from cache immediately
    onMutate: async (savedJokeId) => {
      await queryClient.cancelQueries({ queryKey: savedJokeKeys.all })
      const previous = queryClient.getQueryData<PaginatedResponse<SavedJoke>>(savedJokeKeys.list())
      if (previous) {
        queryClient.setQueryData<PaginatedResponse<SavedJoke>>(savedJokeKeys.list(), {
          ...previous,
          count: previous.count - 1,
          results: previous.results.filter((s) => s.id !== savedJokeId),
        })
      }
      // Drop the row from the saved-state caches so Save flips back at once.
      const previousIndex = queryClient.getQueryData<SavedJokeIndex>(savedJokeKeys.index())
      if (previousIndex) {
        queryClient.setQueryData<SavedJokeIndex>(
          savedJokeKeys.index(),
          Object.fromEntries(Object.entries(previousIndex).filter(([, rowId]) => rowId !== savedJokeId)),
        )
      }
      const previousForJoke = queryClient.getQueriesData<number | null>({ queryKey: [...savedJokeKeys.all, 'joke'] })
      for (const [key, rowId] of previousForJoke) {
        if (rowId === savedJokeId) queryClient.setQueryData(key, null)
      }
      return { previous, previousIndex, previousForJoke }
    },
    onError: (_err, _id, context) => {
      // Roll back on error
      if (context?.previous) {
        queryClient.setQueryData(savedJokeKeys.list(), context.previous)
      }
      if (context?.previousIndex) {
        queryClient.setQueryData(savedJokeKeys.index(), context.previousIndex)
      }
      for (const [key, rowId] of context?.previousForJoke ?? []) queryClient.setQueryData(key, rowId)
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: savedJokeKeys.all })
      queryClient.invalidateQueries({ queryKey: collectionKeys.all })
      queryClient.invalidateQueries({ queryKey: profileKeys.all })
      // A laugh or save is a community signal: refresh formation state and affinity.
      refreshCommunitiesAfterSignal(queryClient)
    },
  })
}
