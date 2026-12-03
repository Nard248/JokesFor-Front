/**
 * JokeDetailPage reader states: signed-out engagement (UXR-001).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { HelmetProvider } from 'react-helmet-async'
import { ToastProvider } from '@/components/ui/toast-provider'
import type { Joke } from '@/lib/api'

const getJokeMock = vi.fn()
vi.mock('@/lib/api', async (orig) => ({
  ...(await orig<typeof import('@/lib/api')>()),
  jokeDetailApi: { get: (...a: unknown[]) => getJokeMock(...a) },
}))

const auth = { isAuthenticated: false }
vi.mock('@/features/auth', () => ({
  useAuth: () => ({ isAuthenticated: auth.isAuthenticated, user: auth.isAuthenticated ? { pk: 1 } : null }),
}))

const reactMutate = vi.fn()
vi.mock('@/features/reactions', () => ({
  useReactions: () => ({ data: undefined }),
  useReactToJoke: () => ({ mutate: reactMutate }),
}))
const saveMutate = vi.fn()
const unsaveMutate = vi.fn()
const savedFor = { data: undefined as number | null | undefined }
// `realSave` switches Save to the real hook (over a mocked adapter) so the
// duplicate-save answer is exercised end to end.
const saveMode = { real: false }
vi.mock('@/features/saved-jokes', async (orig) => {
  const actual = await orig<typeof import('@/features/saved-jokes')>()
  return {
    ...actual,
    useSaveJoke: () => (saveMode.real ? actual.useSaveJoke() : { mutate: saveMutate }),
    useUnsaveJoke: () => ({ mutate: unsaveMutate }),
    useSavedJokeIndex: () => ({ data: undefined }),
    useSavedJokeFor: () => savedFor,
  }
})
const adapterSave = vi.fn()
vi.mock('@/lib/api-adapter', async (orig) => ({
  ...(await orig<typeof import('@/lib/api-adapter')>()),
  savedJokesAdapter: { save: (...a: unknown[]) => adapterSave(...a), list: vi.fn(), unsave: vi.fn(), search: vi.fn() },
}))
vi.mock('@/features/communities/api', () => ({ refreshCommunitiesAfterSignal: vi.fn() }))
const taste: { data: unknown } = { data: undefined }
vi.mock('@/features/insights', () => ({ useTasteProfile: () => taste }))
vi.mock('@/features/streak', () => ({ useStreak: () => ({ data: undefined }) }))
vi.mock('@/features/jokes', () => ({ useJokeSearch: () => ({ data: undefined }) }))
vi.mock('@/features/mystery-box', () => ({ useRollMysteryBox: () => ({ mutate: vi.fn(), isPending: false }) }))
vi.mock('@/features/telemetry', () => ({ recordShare: vi.fn(), useDwell: () => ({ current: null }), useImpression: () => ({ current: null }) }))
vi.mock('@/lib/telemetry', () => ({ trackReveal: vi.fn() }))
vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/ReportJokeButton', () => ({ ReportJokeButton: () => null }))

import { JokeDetailPage } from './JokeDetailPage'

const JOKE: Joke = {
  id: 7,
  text: '',
  setup: 'Why did the scarecrow win an award?',
  punchline: 'He was outstanding in his field.',
  format: { id: 2, name: 'Setup → Punchline', slug: 'setup' },
  age_rating: { id: 1, name: 'Family', slug: 'family', min_age: 0 },
  tones: [],
  categories: [],
  context_tags: [],
  themes: [],
  culture_tags: [],
  language: { id: 1, name: 'English', code: 'en' },
  source: 'community',
  share_image_url: null,
  created_at: '2026-01-01T00:00:00Z',
} as unknown as Joke

function Where() {
  const loc = useLocation()
  return <output data-testid="where">{loc.pathname}</output>
}

function renderPage(path: string | string[] = '/jokes/7') {
  const entries = Array.isArray(path) ? path : [path]
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
            <Routes>
              <Route path="/jokes/:id" element={<JokeDetailPage />} />
              <Route path="*" element={<p>Elsewhere</p>} />
            </Routes>
            <Where />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    </HelmetProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.isAuthenticated = false
  savedFor.data = undefined
  taste.data = undefined
  saveMode.real = false
  saveMutate.mockReset()
  unsaveMutate.mockReset()
  adapterSave.mockReset()
  getJokeMock.mockResolvedValue({ data: JOKE })
})

describe('JokeDetailPage — signed out', () => {
  it('Save opens the sign-up prompt and sends no request', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Save to library' }))
    expect(screen.getByRole('dialog', { name: 'Sign up to save jokes' })).toBeInTheDocument()
    expect(saveMutate).not.toHaveBeenCalled()
  })

  it('a reaction opens the sign-up prompt and sends no request', async () => {
    renderPage()
    await screen.findByText('Why did the scarecrow win an award?')
    fireEvent.click(screen.getAllByRole('button', { name: /LOL/ })[0])
    expect(screen.getByRole('dialog', { name: 'Sign up to react' })).toBeInTheDocument()
    expect(reactMutate).not.toHaveBeenCalled()
  })
})

describe('JokeDetailPage — saved state (UXR-003)', () => {
  beforeEach(() => {
    auth.isAuthenticated = true
  })

  it('shows the server saved state', async () => {
    savedFor.data = 6
    renderPage()
    expect(await screen.findByRole('button', { name: 'Saved' })).toBeInTheDocument()
  })

  it('tapping Saved removes the saved row with a confirmation toast', async () => {
    savedFor.data = 6
    unsaveMutate.mockImplementation((_id: number, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.())
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Saved' }))
    expect(unsaveMutate).toHaveBeenCalledWith(6, expect.anything())
    expect(screen.getByRole('button', { name: 'Save to library' })).toBeInTheDocument()
    expect(screen.getByText('Removed from your library.')).toBeInTheDocument()
  })

  it('an unsave tapped while the save is in flight is sent once the save answers', async () => {
    let answerSave: ((row: { id: number }) => void) | undefined
    saveMutate.mockImplementation((_v: unknown, opts?: { onSuccess?: (row: { id: number }) => void }) => {
      answerSave = opts?.onSuccess
    })
    unsaveMutate.mockImplementation((_id: number, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.())
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Save to library' }))
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
    expect(screen.getByRole('button', { name: 'Save to library' })).toBeInTheDocument()
    expect(unsaveMutate).not.toHaveBeenCalled()

    act(() => answerSave?.({ id: 31 }))
    expect(unsaveMutate).toHaveBeenCalledWith(31, expect.anything())
    expect(screen.getByRole('button', { name: 'Save to library' })).toBeInTheDocument()
    expect(screen.getByText('Removed from your library.')).toBeInTheDocument()
  })

  it('an "already saved" answer shows Saved and no error toast', async () => {
    saveMode.real = true
    adapterSave.mockRejectedValue({
      response: { status: 400, data: { joke: ['This joke is already saved without a collection.'] } },
    })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Save to library' }))
    expect(await screen.findByText('Saved to your library.')).toBeInTheDocument()
    expect(screen.queryByText(/couldn't save/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument()
  })
})

describe('JokeDetailPage — Back (UXR-007)', () => {
  afterEach(() => window.history.replaceState(null, ''))

  it('opened from a shared link (no in-app history), Back goes to Explore', async () => {
    window.history.replaceState({ idx: 0 }, '')
    renderPage('/jokes/7')
    const back = await screen.findByRole('button', { name: /back/i })
    // MOB-006: 44px touch hit area.
    expect(back).toHaveClass('tap44')
    fireEvent.click(back)
    expect(screen.getByTestId('where').textContent).toBe('/explore')
  })

  it('opened from inside the app, Back returns to the previous page', async () => {
    window.history.replaceState({ idx: 1 }, '')
    renderPage(['/search', '/jokes/7'])
    fireEvent.click(await screen.findByRole('button', { name: /back/i }))
    expect(screen.getByTestId('where').textContent).toBe('/search')
  })
})

describe('JokeDetailPage — unavailable and failed loads (UXR-017 / PERF-004)', () => {
  it('a 404 says the joke is not available and links to Explore', async () => {
    getJokeMock.mockRejectedValue({ response: { status: 404 } })
    renderPage('/jokes/999999')
    expect(await screen.findByRole('heading', { level: 1, name: "This joke isn't available" })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Explore jokes' })).toHaveAttribute('href', '/explore')
    // No retry for a missing joke: one request, answered at once.
    expect(getJokeMock).toHaveBeenCalledTimes(1)
  })

  it('a non-numeric id is not available without a request', async () => {
    renderPage('/jokes/not-a-joke')
    expect(await screen.findByRole('heading', { level: 1, name: "This joke isn't available" })).toBeInTheDocument()
    expect(getJokeMock).not.toHaveBeenCalled()
  })

  it('a server error or timeout offers a retry that reloads the joke', async () => {
    getJokeMock.mockRejectedValue({ response: { status: 500 } })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: "We couldn't load this joke" }, { timeout: 4000 })).toBeInTheDocument()
    getJokeMock.mockResolvedValue({ data: JOKE })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Why did the scarecrow win an award?')).toBeInTheDocument()
  })

  it('a timed-out request is not retried: the error shows after one 15 s wait, not two (PERF-004)', async () => {
    getJokeMock.mockRejectedValue({ code: 'ECONNABORTED', message: 'timeout of 15000ms exceeded' })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: "We couldn't load this joke" })).toBeInTheDocument()
    expect(getJokeMock).toHaveBeenCalledTimes(1)
  })

  it('after 8 s of loading says so and offers a way out (3.4, PERF-004)', () => {
    vi.useFakeTimers()
    try {
      getJokeMock.mockReturnValue(new Promise(() => {}))
      renderPage()
      expect(screen.queryByTestId('detail-slow')).toBeNull()
      act(() => { vi.advanceTimersByTime(8000) })
      expect(screen.getByTestId('detail-slow').textContent).toMatch(/taking longer than usual/)
      expect(screen.getByRole('link', { name: 'Cancel and explore jokes' }).getAttribute('href')).toBe('/explore')
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows the skeleton only while loading', async () => {
    let resolve: (v: unknown) => void = () => {}
    getJokeMock.mockReturnValue(new Promise((r) => { resolve = r }))
    renderPage()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    resolve({ data: JOKE })
    expect(await screen.findByText('Why did the scarecrow win an award?')).toBeInTheDocument()
  })
})

describe('JokeDetailPage — "Why you got this one" (COPY-003)', () => {
  const profile = { top_vibe: { slug: 'dad', label: 'Dad jokes', icon: '' }, top_themes: [], top_categories: [] }

  it('is not shown when signed out', async () => {
    taste.data = profile
    renderPage()
    await screen.findByText('Why did the scarecrow win an award?')
    expect(screen.queryByText(/why you got this one/i)).toBeNull()
    expect(screen.queryByText(/your taste/i)).toBeNull()
  })

  it('is not shown without a top vibe', async () => {
    auth.isAuthenticated = true
    taste.data = { top_vibe: null, top_themes: [], top_categories: [] }
    renderPage()
    await screen.findByText('Why did the scarecrow win an award?')
    expect(screen.queryByText(/why you got this one/i)).toBeNull()
  })

  it('gives a grammatical reason for a signed-in reader with a top vibe', async () => {
    auth.isAuthenticated = true
    taste.data = profile
    renderPage()
    expect(await screen.findByText(/why you got this one/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /^Because your top vibe is Dad jokes\s*\.$/ })).toBeInTheDocument()
    expect(screen.queryByText(/the obvious/i)).toBeNull()
  })
})

describe('JokeDetailPage — one set of actions (UXR-022)', () => {
  const knock = {
    ...JOKE,
    setup: null,
    punchline: null,
    text: 'Knock knock.',
    format: { id: 5, name: 'Knock-knock', slug: 'knock' },
    lines: ['Knock knock.', "Who's there?", 'Lettuce.', 'Lettuce who?', "Lettuce in, it's cold!"],
  }
  const image = {
    ...JOKE,
    punchline: null,
    format: { id: 6, name: 'Image', slug: 'image' },
    media: [{ kind: 'image', url: 'https://cdn.example.com/a.jpg', width: 800, height: 600 }],
  }

  it.each([['knock-knock', knock], ['image', image]])('a %s joke page has exactly one Save and one Share', async (_name, joke) => {
    getJokeMock.mockResolvedValue({ data: joke })
    renderPage()
    await screen.findByRole('button', { name: 'Save to library' })
    expect(screen.getAllByRole('button', { name: /^save/i })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^share/i })).toHaveLength(1)
    // Reactions live in "How the internet laughed" only.
    expect(screen.getAllByRole('button', { name: /LOL/ })).toHaveLength(1)
  })
})

describe('JokeDetailPage — one h1 per joke page (A11Y-014)', () => {
  it('the setup is the h1', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Why did the scarecrow win an award?' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('a one-liner is its own h1', async () => {
    getJokeMock.mockResolvedValue({
      data: { ...JOKE, setup: null, punchline: null, text: 'I used to be a banker but I lost interest.', format: { id: 1, name: 'One-liner', slug: 'oneliner' } },
    })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'I used to be a banker but I lost interest.' })).toBeInTheDocument()
  })

  it('a knock-knock page names its format in the h1', async () => {
    getJokeMock.mockResolvedValue({
      data: { ...JOKE, setup: null, punchline: null, text: 'Knock knock.', format: { id: 5, name: 'Knock-knock', slug: 'knock' }, lines: ['Knock knock.', "Who's there?"] },
    })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Knock-knock joke' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('a locked joke without a setup never puts its text in the h1', async () => {
    getJokeMock.mockResolvedValue({
      data: { ...JOKE, setup: null, punchline: null, is_locked: true, text: 'Withheld payoff text', format: { id: 7, name: 'Story', slug: 'story' } },
    })
    renderPage()
    expect(await screen.findByRole('heading', { level: 1, name: 'Story joke' })).toBeInTheDocument()
    expect(screen.queryByText(/withheld payoff/i)).toBeNull()
  })
})

describe('JokeDetailPage — taxonomy chips (COPY-009)', () => {
  it('shows each name once even when a theme and a category share it', async () => {
    getJokeMock.mockResolvedValue({
      data: {
        ...JOKE,
        themes: [{ id: 1, name: 'Family', slug: 'family' }, { id: 2, name: 'Puns', slug: 'puns' }],
        categories: [{ id: 3, name: 'puns', slug: 'puns-cat' }],
        age_rating: { id: 1, name: 'Family-friendly', slug: 'family-friendly', min_age: 0 },
      },
    })
    renderPage()
    await screen.findByText('Why did the scarecrow win an award?')
    expect(screen.getAllByText(/^puns$/i)).toHaveLength(1)
    expect(screen.getByText('Family')).toBeInTheDocument()
    expect(screen.getByText('Family-friendly')).toBeInTheDocument()
  })
})
