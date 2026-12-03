import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, useLocation } from 'react-router'
import type { Joke, JokeSearchParams, PaginatedResponse } from '@/lib/api'
import { EMPTY_SELECTION } from '@/features/discovery/selection'
import { useDiscoveryStore } from '@/features/discovery/store'

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))

// Mock the card so the test focuses on data source, ids, links and params —
// not the card internals (telemetry / reactions). jokeToFlowData passes the
// joke through so the identifying id is preserved.
vi.mock('@/components/FlowJokeCard', () => ({
  FlowJokeCard: ({ joke }: { joke: { id: number | string } }) => (
    <div data-testid="joke-card">joke-{String(joke.id)}</div>
  ),
}))
vi.mock('@/components/flowJokeData', () => ({
  jokeToFlowData: (j: unknown) => j,
}))

const viewport = vi.hoisted(() => ({ isMobile: false }))
vi.mock('@/hooks/useBreakpoint', () => ({
  useBreakpoint: () => ({ isMobile: viewport.isMobile, isTablet: false, isDesktop: !viewport.isMobile }),
}))

const mockUseJokeSearch = vi.fn()
vi.mock('@/features/jokes', () => ({
  useJokeSearch: (params: JokeSearchParams) => mockUseJokeSearch(params),
}))

// /formats/ as the server returns it (alphabetical by name, all 9 formats).
const SERVER_FORMATS = [
  { id: 5, name: 'Anti-joke', slug: 'anti' },
  { id: 9, name: 'Audio', slug: 'audio' },
  { id: 7, name: 'Image', slug: 'image' },
  { id: 3, name: 'Knock-knock', slug: 'knock' },
  { id: 6, name: 'Observational', slug: 'observ' },
  { id: 1, name: 'One-liner', slug: 'oneliner' },
  { id: 2, name: 'Setup → Punchline', slug: 'setup' },
  { id: 4, name: 'Story', slug: 'story' },
  { id: 8, name: 'Video', slug: 'video' },
]
const mockUseFormats = vi.fn()
vi.mock('@/features/create/queries', () => ({
  useFormats: () => mockUseFormats(),
}))

import { ExplorePage } from './ExplorePage'
import { jokesApi } from '@/lib/api'

function makeJoke(id: number): Joke {
  return {
    id,
    text: `joke ${id}`,
    setup: null,
    punchline: null,
    format: 'one_liner',
    age_rating: 'family_friendly',
    tones: [],
    context_tags: [],
    culture_tags: [],
    language: { id: 1, name: 'English', code: 'en' },
    source: 'community',
    share_image_url: null,
    created_at: '2026-01-01T00:00:00Z',
  } as unknown as Joke
}

function page(jokes: Joke[]): PaginatedResponse<Joke> {
  return { count: jokes.length, next: null, previous: null, results: jokes }
}

function LocationState() {
  const location = useLocation()
  return (
    <>
      <output data-testid="explore-url">{location.search}</output>
      <output data-testid="explore-path">{location.pathname}</output>
    </>
  )
}

function renderPage(path = '/explore') {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <ExplorePage />
        <LocationState />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

function lastParams(): JokeSearchParams {
  const calls = mockUseJokeSearch.mock.calls
  return calls[calls.length - 1][0] as JokeSearchParams
}

beforeEach(() => {
  vi.clearAllMocks()
  viewport.isMobile = false
  useDiscoveryStore.getState().setSelection(EMPTY_SELECTION)
  mockUseFormats.mockReturnValue({ data: SERVER_FORMATS, isLoading: false, isError: false })
  mockUseJokeSearch.mockReturnValue({
    data: page([makeJoke(11), makeJoke(12)]),
    isLoading: false,
    isError: false,
  })
})

describe('ExplorePage — real backend search', () => {
  it('renders real jokes and links each card to the correct joke id', () => {
    renderPage()
    const card = screen.getByText('joke-11')
    expect(card).toBeDefined()
    const anchor = card.closest('a')
    expect(anchor?.getAttribute('href')).toBe('/jokes/11?source=explore')
    expect(screen.getByText('joke-12').closest('a')?.getAttribute('href')).toBe(
      '/jokes/12?source=explore',
    )
  })

  it('shows the real total count from the paginated response', () => {
    renderPage()
    expect(screen.getByText('Explore · 2 jokes')).toBeDefined()
  })

  it('pluralises and formats the count ("1 joke", "1,234 jokes")', () => {
    mockUseJokeSearch.mockReturnValue({ data: page([makeJoke(11)]), isLoading: false, isError: false })
    const { unmount } = renderPage()
    expect(screen.getByText('Explore · 1 joke')).toBeDefined()
    unmount()
    mockUseJokeSearch.mockReturnValue({
      data: { count: 1234, next: 'x', previous: null, results: [makeJoke(11)] }, isLoading: false, isError: false,
    })
    renderPage()
    expect(screen.getByText(`Explore · ${(1234).toLocaleString()} jokes`)).toBeDefined()
    expect(screen.queryByText(/jokes loaded/)).toBeNull()
  })

  it('shows a count skeleton, never "0 jokes", while the first page loads', () => {
    mockUseJokeSearch.mockReturnValue({ data: undefined, isLoading: true, isError: false, isFetching: true })
    renderPage()
    expect(screen.getByTestId('explore-count-skeleton')).toBeInTheDocument()
    expect(screen.queryByText(/\b0 jokes?\b/)).toBeNull()
    expect(screen.getByText(/no filters/)).toBeInTheDocument()
  })

  it('keeps the query enabled by default (page:1, no filters)', () => {
    renderPage()
    const p = lastParams()
    expect(p.page).toBe(1)
    expect(p.joke_format).toBeUndefined()
    expect(p.tones).toBeUndefined()
    expect(p.context_tags).toBeUndefined()
  })

  it('maps a Format chip to the REAL backend joke_format slug', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'One-liner' }))
    // The real DB slug is `oneliner`, not the invented `one_liner` (which
    // returned 0 rows). See FLOW_FORMAT_TO_BACKEND_SLUG.
    expect(lastParams().joke_format).toBe('oneliner')
    fireEvent.click(screen.getByRole('button', { name: 'Setup → Punchline' }))
    // Multiple formats join as comma slugs, both real.
    expect(lastParams().joke_format).toBe('oneliner,setup')
  })

  it('maps a Theme chip to context_tags and a Category chip to tones', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Work' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dad' }))
    const p = lastParams()
    expect(p.context_tags).toBe('work')
    expect(p.tones).toBe('dad')
  })

  it('filters the international puns category using the canonical backend slug', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /^Puns$/ }))
    expect(lastParams().tones).toBe('puns')
  })

  it('sends the REAL tone slug for remapped Category chips (office-proper)', () => {
    renderPage()
    // This chip used to send `office`, which returns 0 rows.
    fireEvent.click(screen.getByRole('button', { name: 'Office-proper' }))
    expect(lastParams().tones).toBe('office-proper')
    fireEvent.click(screen.getByRole('button', { name: 'Dad' }))
    expect(lastParams().tones).toBe('office-proper,dad')
  })

  it('does not offer Kid-safe as a category: it is an age rating (D-09)', () => {
    renderPage()
    expect(screen.queryByRole('button', { name: 'Kid-safe' })).toBeNull()
    expect(screen.getByText('Category')).toBeInTheDocument()
  })

  it('offers all 9 formats from /formats/, media included, and filters on them', () => {
    renderPage()
    for (const name of ['One-liner', 'Setup → Punchline', 'Knock-knock', 'Story', 'Anti-joke', 'Observational', 'Image', 'Audio', 'Video']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Video' }))
    fireEvent.click(screen.getByRole('button', { name: 'Image' }))
    expect(lastParams().joke_format).toBe('video,image')
  })

  it('styles a selected chip with the D-16 passing selected state (WCAG 1.4.11)', () => {
    renderPage()
    const chip = screen.getByRole('button', { name: 'Knock-knock' })
    expect(chip).toHaveAttribute('aria-pressed', 'false')
    expect(chip.querySelector('svg')).toBeNull()
    fireEvent.click(chip)
    const selected = screen.getByRole('button', { name: 'Knock-knock' })
    expect(selected).toHaveAttribute('aria-pressed', 'true')
    expect(selected.style.background).toBe('rgb(242, 233, 255)')
    expect(selected.style.border).toBe('1px solid rgb(106, 28, 246)')
    expect(selected.style.color).toBe('rgb(77, 19, 182)')
    // State is not conveyed by colour alone: a check icon appears.
    expect(selected.querySelector('svg')).not.toBeNull()
    expect(selected.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('keeps every format chip usable when /formats/ fails', () => {
    mockUseFormats.mockReturnValue({ data: undefined, isLoading: false, isError: true })
    renderPage()
    for (const name of ['One-liner', 'Knock-knock', 'Image', 'Audio', 'Video']) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    }
    fireEvent.click(screen.getByRole('button', { name: 'Audio' }))
    expect(lastParams().joke_format).toBe('audio')
  })

  it('renders a loading skeleton while fetching', () => {
    mockUseJokeSearch.mockReturnValue({ data: undefined, isLoading: true, isError: false })
    renderPage()
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
  })

  it('renders the empty state when there are no results', () => {
    mockUseJokeSearch.mockReturnValue({ data: page([]), isLoading: false, isError: false })
    renderPage()
    expect(screen.getByText(/No jokes match/)).toBeDefined()
  })

  it('the empty state "Surprise me" opens a random joke (was a dead button)', async () => {
    mockUseJokeSearch.mockReturnValue({ data: page([]), isLoading: false, isError: false })
    const spy = vi.spyOn(jokesApi, 'getRandom').mockResolvedValue({ data: { id: 4242 } } as never)
    renderPage('/explore?tones=dad')
    fireEvent.click(screen.getByRole('button', { name: /Surprise me/ }))
    await waitFor(() => expect(screen.getByTestId('explore-path')).toHaveTextContent('/jokes/4242'))
    expect(spy).toHaveBeenCalled()
  })

  it.each(['Clear all', 'Clear filters'])('%s clears locale and category filters, including URL and saved preferences', (action) => {
    const selection = { language: 'es', country: 'FR', culture_tags: 'spain-everyday' }
    useDiscoveryStore.getState().setSelection(selection)
    const empty = { data: page([]), isLoading: false, isError: false }
    const unfiltered = { data: page([makeJoke(11)]), isLoading: false, isError: false }
    mockUseJokeSearch.mockImplementation((params: JokeSearchParams) =>
      params.language || params.country || params.culture_tags || params.tones ? empty : unfiltered)

    renderPage('/explore?language=es&country=FR&culture_tags=spain-everyday')
    expect(screen.getByText(/3 filters on/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Dad' }))
    expect(screen.getByText(/4 filters on/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: action }))

    expect(lastParams().language).toBeUndefined()
    expect(lastParams().country).toBeUndefined()
    expect(lastParams().culture_tags).toBeUndefined()
    expect(lastParams().tones).toBeUndefined()
    expect(lastParams().page).toBe(1)
    expect(useDiscoveryStore.getState().selection).toEqual(EMPTY_SELECTION)
    const params = new URLSearchParams(screen.getByTestId('explore-url').textContent ?? '')
    // No empty ?language=&country=&culture_tags= noise left in a shareable URL.
    for (const key of ['language', 'country', 'culture_tags', 'tones']) expect(params.has(key)).toBe(false)
    expect(screen.getByText('joke-11')).toBeInTheDocument()
    expect(screen.getByText(/no filters/)).toBeInTheDocument()
  })

  it('does NOT interleave the fabricated "Curator note" editorial tile', () => {
    // Enough results that the old code would have injected the hardcoded
    // editorial quote at result index 4. No real curation source exists.
    mockUseJokeSearch.mockReturnValue({
      data: page([11, 12, 13, 14, 15, 16].map(makeJoke)),
      isLoading: false,
      isError: false,
    })
    renderPage()
    expect(screen.queryByText(/Curator note/i)).toBeNull()
    expect(screen.queryByText(/leaned hard into puns/i)).toBeNull()
    expect(screen.queryByText(/The JokesFor desk/i)).toBeNull()
  })

  it('paginates: "Load more" fetches page 2 and appends the new results', () => {
    // Page 1 has 2 of 3 total (hasMore); page 2 delivers the third joke.
    const p1 = {
      data: { count: 3, next: 'x', previous: null, results: [makeJoke(11), makeJoke(12)] },
      isLoading: false, isError: false, isFetching: false,
    }
    const p2 = {
      data: { count: 3, next: null, previous: 'x', results: [makeJoke(13)] },
      isLoading: false, isError: false, isFetching: false,
    }
    // Return STABLE references per page so the accumulation effect only fires
    // when the page actually changes.
    mockUseJokeSearch.mockImplementation((p: JokeSearchParams) => ((p.page ?? 1) >= 2 ? p2 : p1))

    renderPage()
    // Page 1 rendered; page 3 not yet requested.
    expect(screen.getByText('joke-11')).toBeDefined()
    expect(screen.queryByText('joke-13')).toBeNull()
    expect(lastParams().page).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: /load more/i }))

    // Page 2 requested, and its result is appended to the accumulated grid.
    expect(lastParams().page).toBe(2)
    expect(screen.getByText('joke-11')).toBeDefined()
    expect(screen.getByText('joke-13')).toBeDefined()
  })

  it('keeps the loaded jokes and count on screen while page 2 is still loading', () => {
    const p1 = {
      data: { count: 3, next: 'x', previous: null, results: [makeJoke(11), makeJoke(12)] },
      isLoading: false, isError: false, isFetching: false,
    }
    // Page 2's own query has no data yet: exactly what TanStack reports for a
    // fresh key with no placeholder.
    const pending = { data: undefined, isLoading: true, isError: false, isFetching: true }
    mockUseJokeSearch.mockImplementation((p: JokeSearchParams) => ((p.page ?? 1) >= 2 ? pending : p1))

    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /load more/i }))

    expect(lastParams().page).toBe(2)
    expect(document.querySelector('[aria-busy="true"]')).toBeNull()
    expect(screen.getByText('joke-11')).toBeDefined()
    expect(screen.getByText('joke-12')).toBeDefined()
    expect(screen.getByText('Explore · 3 jokes')).toBeDefined()
    const button = screen.getByRole('button', { name: /loading/i })
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('ExplorePage — page identity (A11Y-014)', () => {
  it('has one h1 and a specific document title', async () => {
    renderPage()
    const headings = screen.getAllByRole('heading', { level: 1 })
    expect(headings).toHaveLength(1)
    expect(headings[0]).toHaveTextContent('Find a joke for any moment.')
    await waitFor(() => expect(document.title).toBe('Explore jokes · JokesFor'))
  })
})

describe('ExplorePage — failures (PERF-005, UXR-017)', () => {
  it('shows an error with a working Try again when the first page fails', () => {
    const refetch = vi.fn()
    mockUseJokeSearch.mockReturnValue({ data: undefined, isLoading: false, isError: true, isFetching: false, refetch })
    renderPage()
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load jokes.")
    expect(screen.queryByText(/No jokes match/)).toBeNull()
    expect(screen.queryByText(/\b0 jokes?\b/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalledTimes(1)
  })

  it('shows an error, not "No jokes match", when the first page is paused offline', () => {
    mockUseJokeSearch.mockReturnValue({ data: undefined, isLoading: false, isError: false, isFetching: false, isPaused: true, refetch: vi.fn() })
    renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load jokes.")
    expect(screen.queryByText(/No jokes match/)).toBeNull()
  })

  it('says "Couldn\'t load more" in a status line and retries the same page', () => {
    const p1 = {
      data: { count: 3, next: 'x', previous: null, results: [makeJoke(11), makeJoke(12)] },
      isLoading: false, isError: false, isFetching: false,
    }
    const refetch = vi.fn()
    const failed = { data: undefined, isLoading: false, isError: true, isFetching: false, refetch }
    mockUseJokeSearch.mockImplementation((p: JokeSearchParams) => ((p.page ?? 1) >= 2 ? failed : p1))
    renderPage()
    // (The test's own <output> URL probe is also a status region.)
    const loadStatus = () => screen.getAllByRole('status').find((el) => el.tagName === 'P')!
    expect(loadStatus()).toHaveTextContent('')

    fireEvent.click(screen.getByRole('button', { name: /load more/i }))
    expect(loadStatus()).toHaveTextContent("Couldn't load more jokes.")
    // The jokes already loaded stay on screen.
    expect(screen.getByText('joke-11')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalledTimes(1)
    expect(lastParams().page).toBe(2)
  })
})

describe('ExplorePage — phone layout (UXR-019)', () => {
  it('folds the filter rows behind a closed "Filters" disclosure on a phone', () => {
    viewport.isMobile = true
    renderPage()
    const summary = screen.getByText('Filters')
    expect(summary.tagName).toBe('SUMMARY')
    const drawer = summary.closest('details')!
    expect(drawer.open).toBe(false)
    // The chips stay in the drawer and still filter once it is opened.
    fireEvent.click(screen.getByRole('button', { name: 'Knock-knock', hidden: true }))
    expect(lastParams().joke_format).toBe('knock')
    expect(screen.getByText('Filters (1)')).toBeInTheDocument()
  })

  it('keeps the drawer closed on arrival when the URL already filters, and counts the filters (UXR-019 deep link)', () => {
    viewport.isMobile = true
    renderPage('/explore?joke_format=knock&tones=dad')
    const summary = screen.getByText('Filters (2)')
    expect(summary.closest('details')!.open).toBe(false)
    // The filters still apply.
    expect(lastParams().joke_format).toBe('knock')
  })

  it('keeps the rows always visible on desktop', () => {
    renderPage()
    expect(document.querySelector('details')).toBeNull()
    expect(screen.getByRole('button', { name: 'Knock-knock' })).toBeInTheDocument()
  })

  it.each([true, false])('shows no ⌘K shortcut hint (no such shortcut exists) — mobile=%s', (isMobile) => {
    viewport.isMobile = isMobile
    renderPage()
    expect(screen.queryByText('⌘K')).toBeNull()
  })
})
