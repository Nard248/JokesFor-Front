/**
 * JokeDetailPage reader states: signed-out engagement (UXR-001).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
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
vi.mock('@/features/insights', () => ({ useTasteProfile: () => ({ data: undefined }) }))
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
    fireEvent.click(await screen.findByRole('button', { name: /back/i }))
    expect(screen.getByTestId('where').textContent).toBe('/explore')
  })

  it('opened from inside the app, Back returns to the previous page', async () => {
    window.history.replaceState({ idx: 1 }, '')
    renderPage(['/search', '/jokes/7'])
    fireEvent.click(await screen.findByRole('button', { name: /back/i }))
    expect(screen.getByTestId('where').textContent).toBe('/search')
  })
})
