import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))

// Card is mocked — Library tests focus on collection wiring + the saved-joke
// adapter, not the card internals (telemetry / reactions need a QueryClient).
vi.mock('@/components/FlowJokeCard', () => ({
  FlowJokeCard: ({ joke }: { joke: { id: number | string } }) => (
    <div data-testid="joke-card">joke-{String(joke.id)}</div>
  ),
}))

const mockUseCollections = vi.fn()
vi.mock('@/features/collections', () => ({
  useCollections: () => mockUseCollections(),
}))

const mockUseSavedJokePages = vi.fn()
vi.mock('@/features/saved-jokes', () => ({
  useSavedJokePages: (enabled: boolean) => mockUseSavedJokePages(enabled),
}))

const mockUseAuth = vi.fn()
vi.mock('@/features/auth', () => ({ useAuth: () => mockUseAuth() }))

// The reader-collections flag (D-05) ships off; the collection tests below
// exercise the UI the flag restores.
const features = vi.hoisted(() => ({ FEATURES: { readerCollections: false } }))
vi.mock('@/lib/features', () => features)

import { LibraryPage } from './LibraryPage'
import { savedJokeToFlowData } from '@/components/flowJokeData'

function collectionsPage(items: { id: number; name: string; joke_count: number; is_default: boolean }[]) {
  return { data: { count: items.length, next: null, previous: null, results: items } }
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/library']}>
      <LibraryPage />
    </MemoryRouter>,
  )
}

type Row = { id: number; joke: { id: number; text: string; setup: string | null; punchline: string | null; format: { slug: string } } }
const row = (id: number, text = `Joke ${id}`): Row => ({
  id,
  joke: { id: id + 1000, text, setup: null, punchline: null, format: { slug: 'oneliner' } },
})

/** What useSavedJokePages returns once loaded. */
function savedPages(results: Row[], extra: Record<string, unknown> = {}) {
  return {
    data: { pages: [{ count: results.length, next: null, previous: null, results }], pageParams: [1] },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    ...extra,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  features.FEATURES.readerCollections = false
  mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false, user: { pk: 1 } })
  mockUseCollections.mockReturnValue(
    collectionsPage([
      { id: 7, name: 'Office-safe', joke_count: 4, is_default: false },
      { id: 9, name: 'Dad jokes', joke_count: 2, is_default: true },
    ]),
  )
  mockUseSavedJokePages.mockReturnValue(savedPages([]))
})

describe('LibraryPage — collection controls are wired (FEATURES.readerCollections on)', () => {
  beforeEach(() => {
    features.FEATURES.readerCollections = true
  })

  it('the "New collection" button routes to /collections', () => {
    renderPage()
    const link = screen.getByRole('link', { name: /new collection/i })
    expect(link.getAttribute('href')).toBe('/collections')
  })

  it('collection tiles navigate to /collections/:id', () => {
    renderPage()
    // Named by their visible text (the redundant "Open collection …"
    // aria-label was dropped, A11Y-016).
    expect(screen.getByRole('link', { name: /^office-safe/i }).getAttribute('href')).toBe('/collections/7')
    expect(screen.getByRole('link', { name: /^dad jokes/i }).getAttribute('href')).toBe('/collections/9')
  })

  it('the empty-state "Create collection" button routes to /collections', () => {
    mockUseCollections.mockReturnValue(collectionsPage([]))
    renderPage()
    const link = screen.getByRole('link', { name: /create collection/i })
    expect(link.getAttribute('href')).toBe('/collections')
  })
})

describe('LibraryPage — the Saved page (D-05, WP-13)', () => {
  it('has the h1 "Saved" and no collections UI while the flag is off', () => {
    mockUseSavedJokePages.mockReturnValue(savedPages([row(1)]))
    renderPage()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Saved')
    expect(mockUseCollections).not.toHaveBeenCalled()
    expect(screen.queryByText(/collection/i)).toBeNull()
    expect(screen.queryByRole('link', { name: /new collection/i })).toBeNull()
  })

  it('signed out: shows the sign-in invitation and sends no /saved-jokes/ request', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false, user: null })
    renderPage()
    expect(mockUseSavedJokePages).not.toHaveBeenCalled()
    expect(screen.getByRole('heading', { name: 'Sign in to keep the jokes you like' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create account' }).getAttribute('href')).toBe('/register?returnTo=%2Flibrary')
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login?returnTo=%2Flibrary')
    expect(screen.queryByText(/0 saved/i)).toBeNull()
  })

  it('loading: skeletons for the count and the list, no "0 saved"', () => {
    mockUseSavedJokePages.mockReturnValue({ ...savedPages([]), data: undefined, isPending: true })
    renderPage()
    expect(screen.getByRole('status', { name: /loading your saved jokes/i })).toBeInTheDocument()
    expect(screen.getByTestId('saved-count-skeleton')).toBeInTheDocument()
    expect(screen.queryByText(/0 saved/i)).toBeNull()
    expect(screen.queryByText(/nothing saved yet/i)).toBeNull()
  })

  it('an API error shows the error with Retry, not an empty "0 saved" library', () => {
    const refetch = vi.fn()
    mockUseSavedJokePages.mockReturnValue({ ...savedPages([]), data: undefined, isError: true, refetch })
    renderPage()
    expect(screen.getByRole('alert').textContent).toContain("We couldn't load your saved jokes.")
    expect(screen.queryByText(/0 saved/i)).toBeNull()
    expect(screen.queryByText(/nothing saved yet/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('empty: the honest copy and one next action', () => {
    renderPage()
    expect(screen.getByText('Nothing saved yet.')).toBeInTheDocument()
    expect(screen.getByText('Tap Save on any joke to keep it here.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /browse explore/i }).getAttribute('href')).toBe('/explore')
    expect(document.body.textContent).not.toMatch(/heart-click|from anywhere|click to open/i)
  })

  it('lists every loaded save (no 12-card cap) with the server total, and Load more fetches the next page', () => {
    const fetchNextPage = vi.fn()
    const rows = Array.from({ length: 15 }, (_, i) => row(i + 1))
    mockUseSavedJokePages.mockReturnValue({
      ...savedPages(rows),
      data: { pages: [{ count: 140, next: 'next', previous: null, results: rows }], pageParams: [1] },
      hasNextPage: true,
      fetchNextPage,
    })
    renderPage()
    expect(mockUseSavedJokePages).toHaveBeenCalledWith(true)
    expect(screen.getAllByTestId('joke-card')).toHaveLength(15)
    expect(screen.getByText('140 saved')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }))
    expect(fetchNextPage).toHaveBeenCalled()
  })

  it('search filters the loaded saves and keeps the focus ring (no inline outline: none)', () => {
    mockUseSavedJokePages.mockReturnValue(savedPages([row(1, 'Why did the cat sit'), row(2, 'Knock knock')]))
    renderPage()
    const input = screen.getByRole('textbox', { name: 'Search saved jokes' })
    expect(input.style.outline).toBe('')
    fireEvent.change(input, { target: { value: 'cat' } })
    expect(screen.getAllByTestId('joke-card').map((el) => el.textContent)).toEqual(['joke-1001'])
  })

  it.each([
    [false, 0],
    [true, 0],
    [false, 3],
    [true, 3],
  ])('has exactly one solid primary action (collections flag %s, %i saves)', (flag, saves) => {
    features.FEATURES.readerCollections = flag
    mockUseCollections.mockReturnValue(collectionsPage([]))
    mockUseSavedJokePages.mockReturnValue(savedPages(Array.from({ length: saves }, (_, i) => row(i + 1))))
    renderPage()
    expect(document.querySelectorAll('.btn-flow-primary')).toHaveLength(1)
  })
})

describe('savedJokeToFlowData — real DB format slugs', () => {
  it('resolves a saved setup-punchline (real slug `setup`) to the setup skin', () => {
    const flow = savedJokeToFlowData({
      id: 100,
      joke: { id: 5, text: '', setup: 'Setup?', punchline: 'Punch!', format: { slug: 'setup' } },
    })
    expect(flow).not.toBeNull()
    expect(flow!.fmt).toBe('setup')
    expect(flow!.setup).toBe('Setup?')
    expect(flow!.punch).toBe('Punch!')
  })

  it('resolves the other real slugs (observ / knock)', () => {
    expect(
      savedJokeToFlowData({ id: 1, joke: { id: 1, text: 'x', setup: null, punchline: null, format: { slug: 'observ' } } })?.fmt,
    ).toBe('observ')
    expect(
      savedJokeToFlowData({ id: 2, joke: { id: 2, text: 'x', setup: null, punchline: null, format: { slug: 'knock' } } })?.fmt,
    ).toBe('knock')
  })

  it('returns null (skip render) for an unrecognized format slug', () => {
    expect(
      savedJokeToFlowData({ id: 3, joke: { id: 3, text: 'x', setup: null, punchline: null, format: { slug: 'hologram' } } }),
    ).toBeNull()
  })
})

describe('LibraryPage — page title (A11Y-014)', () => {
  it('names the page in the document title', async () => {
    renderPage()
    await waitFor(() => expect(document.title).toBe('Saved jokes · JokesFor'))
  })
})
