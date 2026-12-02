/**
 * JokeDetailPage reader states: signed-out engagement (UXR-001).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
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
vi.mock('@/features/saved-jokes', () => ({
  useSaveJoke: () => ({ mutate: saveMutate }),
}))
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

function renderPage(path = '/jokes/7') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <HelmetProvider>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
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
