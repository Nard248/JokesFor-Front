import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactionResponse } from '@/lib/api'
import { applyReaction, reactionsKeys, useReactToJoke } from './api'

// UXR-011: reaction tiles must respond immediately, not after the round trip.

const react = vi.fn()
const get = vi.fn()
vi.mock('@/lib/api', () => ({
  reactionsApi: {
    react: (jokeId: number, reaction: string) => react(jokeId, reaction),
    get: (jokeId: number) => get(jokeId),
  },
}))
vi.mock('@/features/communities/api', () => ({ refreshCommunitiesAfterSignal: vi.fn() }))

const JOKE = 11442
const KEY = reactionsKeys.joke(JOKE)
const none: ReactionResponse = { my_reaction: null, counts: { lol: 3, crying: 1, hmm: 0, eyeroll: 0 } }

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  client.setQueryData(KEY, none)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useReactToJoke(JOKE), { wrapper })
  return { client, result }
}

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

beforeEach(() => {
  react.mockReset()
  get.mockReset()
  get.mockResolvedValue({ data: none })
})

describe('applyReaction', () => {
  it('adds, switches and toggles off like the server', () => {
    const lol = applyReaction(none, 'lol')
    expect(lol).toEqual({ my_reaction: 'lol', counts: { lol: 4, crying: 1, hmm: 0, eyeroll: 0 } })
    const switched = applyReaction(lol, 'crying')
    expect(switched).toEqual({ my_reaction: 'crying', counts: { lol: 3, crying: 2, hmm: 0, eyeroll: 0 } })
    expect(applyReaction(switched, 'crying')).toEqual({ my_reaction: null, counts: { lol: 3, crying: 1, hmm: 0, eyeroll: 0 } })
  })

  it('never drives a count below zero', () => {
    const stale: ReactionResponse = { my_reaction: 'hmm', counts: { lol: 0, crying: 0, hmm: 0, eyeroll: 0 } }
    expect(applyReaction(stale, 'hmm').counts.hmm).toBe(0)
  })
})

describe('useReactToJoke — optimistic update', () => {
  it('updates the cache before the request resolves, then keeps the server state', async () => {
    const pending = deferred<{ data: ReactionResponse }>()
    react.mockReturnValue(pending.promise)
    const { client, result } = setup()

    act(() => result.current.mutate('lol'))
    await waitFor(() =>
      expect(client.getQueryData<ReactionResponse>(KEY)?.my_reaction).toBe('lol'),
    )
    expect(client.getQueryData<ReactionResponse>(KEY)?.counts.lol).toBe(4)
    expect(react).toHaveBeenCalledWith(JOKE, 'lol')

    const server: ReactionResponse = { my_reaction: 'lol', counts: { lol: 9, crying: 1, hmm: 0, eyeroll: 0 } }
    get.mockResolvedValue({ data: server })
    await act(async () => pending.resolve({ data: server }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(client.getQueryData<ReactionResponse>(KEY)).toEqual(server)
  })

  it('restores the previous state when the request fails', async () => {
    const pending = deferred<{ data: ReactionResponse }>()
    react.mockReturnValue(pending.promise)
    const { client, result } = setup()

    act(() => result.current.mutate('lol'))
    await waitFor(() =>
      expect(client.getQueryData<ReactionResponse>(KEY)?.my_reaction).toBe('lol'),
    )

    await act(async () => pending.reject(new Error('500')))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(client.getQueryData<ReactionResponse>(KEY)).toEqual(none)
  })

  it('does not invent counts when nothing is cached yet', async () => {
    const pending = deferred<{ data: ReactionResponse }>()
    react.mockReturnValue(pending.promise)
    const { client, result } = setup()
    client.removeQueries({ queryKey: KEY })

    act(() => result.current.mutate('lol'))
    await waitFor(() => expect(react).toHaveBeenCalled())
    expect(client.getQueryData(KEY)).toBeUndefined()
    await act(async () => pending.resolve({ data: { ...none, my_reaction: 'lol' } }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })
})

describe('useReactToJoke — concurrent taps and failures (UXR-011 r1b)', () => {
  it('does not flash the first reaction back when it answers while a second tap is in flight', async () => {
    const first = deferred<{ data: ReactionResponse }>()
    const second = deferred<{ data: ReactionResponse }>()
    react.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { client, result } = setup()
    const seen: Array<string | null | undefined> = []
    const unsubscribe = client.getQueryCache().subscribe(() => {
      seen.push(client.getQueryData<ReactionResponse>(KEY)?.my_reaction)
    })

    act(() => result.current.mutate('lol'))
    await waitFor(() => expect(client.getQueryData<ReactionResponse>(KEY)?.my_reaction).toBe('lol'))
    act(() => result.current.mutate('crying'))
    await waitFor(() => expect(client.getQueryData<ReactionResponse>(KEY)?.my_reaction).toBe('crying'))
    seen.length = 0

    // The first request answers with the state it produced ("lol").
    await act(async () => first.resolve({ data: { my_reaction: 'lol', counts: { lol: 4, crying: 1, hmm: 0, eyeroll: 0 } } }))
    expect(client.getQueryData<ReactionResponse>(KEY)?.my_reaction).toBe('crying')
    expect(seen).not.toContain('lol')

    const final: ReactionResponse = { my_reaction: 'crying', counts: { lol: 3, crying: 2, hmm: 0, eyeroll: 0 } }
    get.mockResolvedValue({ data: final })
    await act(async () => second.resolve({ data: final }))
    await waitFor(() => expect(client.getQueryData<ReactionResponse>(KEY)).toEqual(final))
    unsubscribe()
  })

  it('tells the reader when a reaction could not be saved', async () => {
    const { ToastContext } = await import('@/components/ui/toast')
    const toast = vi.fn()
    react.mockRejectedValue(new Error('500'))
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    client.setQueryData(KEY, none)
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <ToastContext.Provider value={{ toast }}>{children}</ToastContext.Provider>
      </QueryClientProvider>
    )
    const { result } = renderHook(() => useReactToJoke(JOKE), { wrapper })
    act(() => result.current.mutate('lol'))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(client.getQueryData(KEY)).toEqual(none)
    expect(toast).toHaveBeenCalledWith({ message: "Couldn't save your reaction. Try again.", variant: 'error' })
  })
})
