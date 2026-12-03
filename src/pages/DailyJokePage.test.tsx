import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

const mockUseTodaysJoke = vi.fn()
const mockUseHistory = vi.fn()
vi.mock('@/features/daily-joke', () => ({
  useTodaysJoke: () => mockUseTodaysJoke(),
  useDailyJokeHistory: () => mockUseHistory(),
}))

// JotdHero pulls in save/telemetry hooks — stub them so the page renders without
// query/router-dependent side effects.
vi.mock('@/features/saved-jokes', () => ({ useSaveJoke: () => ({ mutate: vi.fn() }) }))
vi.mock('@/features/telemetry', () => ({ recordShare: vi.fn(), useDwell: () => ({ current: null }) }))
vi.mock('@/lib/telemetry', () => ({ trackReveal: vi.fn() }))

const mockUseAuth = vi.fn()
vi.mock('@/features/auth', () => ({ useAuth: () => mockUseAuth() }))

import { DailyJokePage } from './DailyJokePage'
import { EMPTY_SELECTION } from '@/features/discovery/selection'
import { useDiscoveryStore } from '@/features/discovery/store'

const TODAY = {
  joke: { id: 5, text: 'A one-liner about mornings.', setup: null, punchline: null },
  date: '2026-07-13',
  issue_label: 'Vol. I · No. 042',
}
const TODAY_MEDIA = {
  joke: {
    id: 6,
    text: '',
    setup: 'A cat wearing sunglasses',
    punchline: null,
    media: [{ kind: 'image', url: 'https://cdn.example.com/daily-6.jpg', width: 800, height: 600 }],
  },
  date: '2026-07-13',
  issue_label: 'Vol. I · No. 043',
}
const TODAY_VIDEO = {
  joke: {
    id: 7,
    text: '',
    setup: 'A dog skateboarding',
    punchline: null,
    media: [{
      kind: 'video',
      url: 'https://cdn.example.com/daily-7.mp4',
      poster_url: 'https://cdn.example.com/daily-7-poster.jpg',
      width: 1280,
      height: 720,
    }],
  },
  date: '2026-07-13',
  issue_label: 'Vol. I · No. 044',
}
const TODAY_AUDIO = {
  joke: {
    id: 8,
    text: '',
    setup: 'A very punny podcast clip',
    punchline: null,
    media: [{ kind: 'audio', url: 'https://cdn.example.com/daily-8.mp3' }],
  },
  date: '2026-07-13',
  issue_label: 'Vol. I · No. 045',
}
// `/daily-jokes/history/` returns a bare list (no pagination envelope).
const HISTORY = [
  { joke: { id: 1, text: 'History joke one.' }, date: '2026-07-12' },
  { joke: { id: 2, text: 'History joke two.' }, date: '2026-07-11' },
]

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <DailyJokePage />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockUseTodaysJoke.mockReturnValue({ data: TODAY, isLoading: false })
  mockUseHistory.mockReturnValue({ data: HISTORY, isLoading: false })
  mockUseAuth.mockReturnValue({ isAuthenticated: true })
  useDiscoveryStore.getState().setSelection(EMPTY_SELECTION)
})

describe('DailyJokePage — history', () => {
  it('renders history tiles from the bare-list response', () => {
    renderPage()
    expect(screen.getByText('History joke one.', { exact: false })).toBeDefined()
    expect(screen.getByText('History joke two.', { exact: false })).toBeDefined()
  })

  it('asks an anonymous reader to sign in instead of blaming the selection', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false })
    mockUseHistory.mockReturnValue({ data: undefined, isLoading: false, isError: false })
    renderPage()
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/login')
    expect(screen.queryByText(/could not be loaded/)).toBeNull()
    expect(screen.queryByText(/this selection/)).toBeNull()
  })

  // English-only MVP (owner decision 2026-12-03, decisions.md conflict 7): the
  // empty-history copy is neutral in every mode and never points at a language
  // picker, even when a stored selection still narrows the history.
  it('uses neutral copy for an empty history even when a selection is stored', () => {
    mockUseHistory.mockReturnValue({ data: [], isLoading: false, isError: false })
    useDiscoveryStore.getState().setSelection({ ...EMPTY_SELECTION, language: 'fr' })
    renderPage()
    expect(screen.getByText(/No history yet/)).toBeDefined()
    expect(screen.queryByText(/this selection/)).toBeNull()
    expect(screen.queryByText(/joke languages/)).toBeNull()
  })

  it('uses neutral copy for an empty, unfiltered history', () => {
    mockUseHistory.mockReturnValue({ data: [], isLoading: false, isError: false })
    renderPage()
    expect(screen.getByText(/No history yet/)).toBeDefined()
    expect(screen.queryByText(/this selection/)).toBeNull()
  })

  it('reports a load failure as a failure', () => {
    mockUseHistory.mockReturnValue({ data: undefined, isLoading: false, isError: true })
    renderPage()
    expect(screen.getByText(/History could not be loaded/)).toBeDefined()
  })
})

describe('DailyJokePage — truthful personalization copy (COPY-003)', () => {
  it('does not claim "Picked for you" to a signed-out reader', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false })
    renderPage()
    expect(screen.queryByText(/picked for you/i)).toBeNull()
    expect(screen.getByText('One per morning. Fresh.')).toBeDefined()
  })

  it('says "Picked for you" to a signed-in reader (their daily pick is personalized)', () => {
    renderPage()
    expect(screen.getByText(/picked for you/i)).toBeDefined()
  })

  it('has no hand-picked claim in the page description', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false })
    renderPage()
    await waitFor(() => {
      const meta = document.head.querySelector('meta[name="description"]')
      expect(meta?.getAttribute('content')).toMatch(/fresh joke every day/i)
    })
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).not.toMatch(/hand-picked/i)
  })
})

// UXR-009 (r1a v2): signed out, Today is this page; 'Back to Today' led to
// /flow-canvas, which is a sign-in wall.
// A11Y-014 (r1a v2): /daily had no h1; its first heading was an h2.
describe('DailyJokePage — headings', () => {
  it('has exactly one h1, the page title', () => {
    renderPage()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toBe("Today's joke.")
  })
})

describe('DailyJokePage — Back to Today', () => {
  it('is not offered to a signed-out reader', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false })
    renderPage()
    expect(screen.queryByRole('link', { name: /back to today/i })).toBeNull()
  })

  it('takes a signed-in reader to their home', () => {
    renderPage()
    expect(screen.getByRole('link', { name: /back to today/i })).toHaveAttribute('href', '/flow-canvas')
  })
})

describe('DailyJokePage — empty today state (English-only MVP)', () => {
  it('shows neutral copy and an Explore link when no daily joke exists', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false })
    mockUseTodaysJoke.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: { response: { status: 404 } },
      refetch: vi.fn(),
    })
    renderPage()
    expect(screen.getByText('No daily joke yet.')).toBeDefined()
    expect(screen.getByText('Explore the collection.')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Explore jokes' }).getAttribute('href')).toBe('/explore')
    expect(screen.queryByText(/language|country|culture/i)).toBeNull()
    // Nothing failed, so there is nothing to retry.
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('an empty answer (204, no error) shows the same neutral copy, not a load failure (WP-14 r1b)', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false })
    mockUseTodaysJoke.mockReturnValue({ data: undefined, isLoading: false, error: null, refetch: vi.fn() })
    renderPage()
    expect(screen.getByText('No daily joke yet.')).toBeDefined()
    expect(screen.queryByText(/could not be loaded/)).toBeNull()
  })

  it('a failure says so and offers Try again, with a 44px Explore link beside it', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false })
    const refetch = vi.fn()
    mockUseTodaysJoke.mockReturnValue({ data: undefined, isLoading: false, error: { response: { status: 500 } }, refetch })
    renderPage()
    expect(screen.getByText('The daily joke could not be loaded.')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Explore jokes' })).toHaveStyle({ minHeight: '44px' })
  })
})

describe('DailyJokePage', () => {
  it('renders the REAL issue_label from the /daily-jokes/today/ response', () => {
    renderPage()
    // The label is now data-driven ("Daily · " + the response's issue_label),
    // not the previously hardcoded "Daily · Vol. I · No. 042" literal.
    expect(screen.getByText('Daily · Vol. I · No. 042')).toBeDefined()
  })

  it('falls back to a plain "Daily" label when issue_label is absent (no fabricated number)', () => {
    mockUseTodaysJoke.mockReturnValue({ data: { ...TODAY, issue_label: undefined }, isLoading: false })
    renderPage()
    expect(screen.getByText('Daily')).toBeDefined()
    // No fabricated "No. NNN" edition number anywhere.
    expect(screen.queryByText(/No\.\s*\d/)).toBeNull()
  })

  it('history tiles keep the real weekday but drop the fabricated "No. NNN" edition number', () => {
    // Use a today label without a "No." so any "No. NNN" match can only come
    // from the (now-removed) history-tile fabrication.
    mockUseTodaysJoke.mockReturnValue({ data: { ...TODAY, issue_label: 'Vol. II' }, isLoading: false })
    renderPage()
    expect(screen.getByText('History joke one.', { exact: false })).toBeDefined()
    expect(screen.queryByText(/No\.\s*\d/)).toBeNull()
  })

  it('renders the media hero (Image eyebrow + img) when the daily joke carries media', () => {
    mockUseTodaysJoke.mockReturnValue({ data: TODAY_MEDIA, isLoading: false })
    renderPage()
    expect(screen.getByText('Image')).toBeDefined()
    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/daily-6.jpg')
  })

  it('video-media daily joke renders an img with the POSTER url, never the raw mp4 url', () => {
    mockUseTodaysJoke.mockReturnValue({ data: TODAY_VIDEO, isLoading: false })
    renderPage()
    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/daily-7-poster.jpg')
    expect(img.getAttribute('src')).not.toMatch(/\.mp4$/)
  })

  it('audio-media daily joke renders no img and shows the static audio placeholder', () => {
    mockUseTodaysJoke.mockReturnValue({ data: TODAY_AUDIO, isLoading: false })
    renderPage()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByTestId('daily-audio-placeholder')).toBeInTheDocument()
  })
})

describe('DailyJokePage — provenance badges', () => {
  it('shows language, origin and AI-generated badges on the daily hero', () => {
    mockUseTodaysJoke.mockReturnValue({
      data: {
        ...TODAY,
        joke: {
          ...TODAY.joke,
          language: { id: 3, code: 'hy', name: 'Armenian', native_name: 'Հայերեն' },
          origin_country: { code: 'AM', name: 'Armenia', native_name: 'Հայաստան' },
          editorial_status: 'ai_screened',
        },
      },
      isLoading: false,
    })
    renderPage()
    expect(screen.getByText('Հայերեն')).toHaveAttribute('lang', 'hy')
    expect(screen.getByTestId('joke-origin-badge')).toHaveTextContent('Armenia')
    expect(screen.getByTestId('joke-ai-badge')).toBeInTheDocument()
  })

  it('shows no badges for the plain English daily joke', () => {
    renderPage()
    expect(screen.queryByTestId('joke-provenance')).toBeNull()
  })
})
