import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

// ── Navigation ───────────────────────────────────────────────────────────────
const navigateSpy = vi.fn()
vi.mock('react-router', async (orig) => ({
  ...(await orig<typeof import('react-router')>()),
  useNavigate: () => navigateSpy,
}))

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

// ── Pack data (controlled per test) ──────────────────────────────────────────
const mockUsePack = vi.fn()
const recordProgressSpy = vi.fn()
vi.mock('@/features/packs', () => ({
  usePack: () => mockUsePack(),
  useRecordPackProgress: () => ({ mutate: recordProgressSpy }),
}))

// ── FlowJokeCard's peripheral hooks (no-op; avoid QueryClient/network) ───────
const reactSpy = vi.fn()
vi.mock('@/features/reactions', () => ({
  useReactions: () => ({ data: undefined }),
  useReactToJoke: () => ({ mutate: reactSpy }),
}))
vi.mock('@/features/saved-jokes', () => ({
  useSaveJoke: () => ({ mutate: vi.fn() }),
  useUnsaveJoke: () => ({ mutate: vi.fn() }),
  useSavedJokeIndex: () => ({ data: undefined }),
}))
vi.mock('@/features/telemetry', () => ({
  useImpression: () => ({ current: null }),
  useDwell: () => ({ current: null }),
  recordShare: vi.fn(),
}))
vi.mock('@/lib/telemetry', () => ({ trackReveal: vi.fn() }))
const isAuthenticatedMock = vi.fn(() => true)
vi.mock('@/features/auth', () => ({ useAuth: () => ({ isAuthenticated: isAuthenticatedMock(), user: null }) }))

import { PackDetailPage } from './PackDetailPage'

function oneLiner(id: number, text: string) {
  return { id, format: 'one-liner', text, setup: '', punchline: '' }
}

function makePack(overrides: Record<string, unknown> = {}) {
  return {
    slug: 'office-banter-tuesday',
    title: 'Office Banter Tuesday',
    subtitle: 'Standup-ready punchlines.',
    description: '10 work-safe jokes engineered to win a Tuesday standup.',
    cover_color: '#6A1CF6',
    is_featured: true,
    joke_count: 2,
    user_progress: null,
    // The seeded packs number their entries from order 0.
    jokes: [
      { order: 1, joke: oneLiner(14, 'Second joke in the pack.') },
      { order: 0, joke: oneLiner(130, 'First joke in the pack.') },
    ],
    ...overrides,
  }
}

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/packs/office-banter-tuesday']}>
        <Routes>
          <Route path="/packs/:slug" element={<PackDetailPage />} />
          <Route path="/jokes/:id" element={<p>Joke detail page</p>} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

beforeEach(() => {
  navigateSpy.mockReset()
  recordProgressSpy.mockReset()
  reactSpy.mockReset()
  mockUsePack.mockReset()
  isAuthenticatedMock.mockReturnValue(true)
})

describe('PackDetailPage hero contrast (A11Y-008)', () => {
  it('uses white hero text on a dark violet cover', () => {
    mockUsePack.mockReturnValue({ data: makePack({ cover_color: '#6A1CF6' }), isLoading: false, isError: false })
    renderPage()
    const hero = screen.getByRole('heading', { level: 1, name: 'Office Banter Tuesday' }).closest('article')!
    // jsdom normalises the inline colour to rgb().
    expect(hero.style.color).toBe('rgb(255, 255, 255)')
  })

  it('uses dark ink on a light cover', () => {
    mockUsePack.mockReturnValue({ data: makePack({ cover_color: '#D6F2FF' }), isLoading: false, isError: false })
    renderPage()
    const hero = screen.getByRole('heading', { level: 1 }).closest('article')!
    expect(hero.style.color).toBe('rgb(26, 26, 26)')
  })

  it('never fades hero text with opacity', () => {
    mockUsePack.mockReturnValue({ data: makePack(), isLoading: false, isError: false })
    renderPage()
    expect(screen.getByText('Standup-ready punchlines.').style.opacity).toBe('')
    expect(screen.getByText(/engineered to win a Tuesday standup/).style.opacity).toBe('')
    expect(screen.getByText(/Featured pack/).style.opacity).toBe('')
  })
})

describe('PackDetailPage entries (A11Y-015)', () => {
  beforeEach(() => {
    mockUsePack.mockReturnValue({ data: makePack(), isLoading: false, isError: false })
  })

  it('nests no interactive control inside another', () => {
    renderPage()
    expect(screen.getAllByTestId('pack-entry')).toHaveLength(2)
    expect(document.querySelectorAll('button button, button a, a button, a a')).toHaveLength(0)
  })

  it('a reaction click inside a card does not open the joke', () => {
    renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: 'LOL' })[0])
    expect(reactSpy).toHaveBeenCalledWith('lol', expect.anything())
    expect(navigateSpy).not.toHaveBeenCalled()
    expect(recordProgressSpy).not.toHaveBeenCalled()
  })

  it('Save and Share inside a card do not open the joke', () => {
    renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: /save/i })[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'Share joke' })[0])
    expect(navigateSpy).not.toHaveBeenCalled()
  })

  it('the explicit Open joke link opens the joke and records progress', () => {
    renderPage()
    const link = screen.getAllByRole('link', { name: /^Open joke/ })[0]
    expect(link).toHaveAttribute('href', '/jokes/130?source=pack')
    fireEvent.click(link)
    expect(recordProgressSpy).toHaveBeenCalledWith(0)
    expect(screen.getByText('Joke detail page')).toBeInTheDocument()
  })

  it('clicking the card body still opens the joke', () => {
    renderPage()
    fireEvent.click(screen.getByText('First joke in the pack.'))
    expect(navigateSpy).toHaveBeenCalledWith('/jokes/130?source=pack')
    expect(recordProgressSpy).toHaveBeenCalledWith(0)
  })
})

describe('PackDetailPage numbering (COPY-017)', () => {
  it('numbers entries from 01 in order, even when stored orders start at 0', () => {
    mockUsePack.mockReturnValue({ data: makePack(), isLoading: false, isError: false })
    renderPage()
    const entries = screen.getAllByTestId('pack-entry')
    expect(entries[0]).toHaveTextContent(/^01/)
    expect(entries[0]).toHaveTextContent('First joke in the pack.')
    expect(entries[1]).toHaveTextContent(/^02/)
    expect(screen.queryByText('00')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open joke 01' })).toHaveAttribute('href', '/jokes/130?source=pack')
  })

  it('does not mark the first entry read before the pack is started', () => {
    mockUsePack.mockReturnValue({ data: makePack(), isLoading: false, isError: false })
    renderPage()
    const badge = within(screen.getAllByTestId('pack-entry')[0]).getByText(/^\d{2}$/)
    // Unread badge is ink; read is lime.
    expect(badge.style.background).toBe('rgb(26, 26, 26)')
  })
})

describe('PackDetailPage progress counter (COPY-017)', () => {
  it('says "1 of 2" after reading entry 01 (stored order 0), not "0 of 2"', () => {
    mockUsePack.mockReturnValue({
      data: makePack({ user_progress: { last_read_entry: 0, completed_at: null } }),
      isLoading: false,
      isError: false,
    })
    renderPage()
    expect(screen.getByText('1 of 2')).toBeInTheDocument()
    expect(screen.queryByText('0 of 2')).not.toBeInTheDocument()
    // Entry 01 is shown as read (lime), entry 02 is not.
    const [first, second] = screen.getAllByTestId('pack-entry')
    expect(within(first).getByText('01').style.background).not.toBe('rgb(26, 26, 26)')
    expect(within(second).getByText('02').style.background).toBe('rgb(26, 26, 26)')
  })
})

describe('PackDetailPage back link (MOB-006)', () => {
  it('has a 44px touch hit area and goes back', () => {
    mockUsePack.mockReturnValue({ data: makePack(), isLoading: false, isError: false })
    renderPage()
    const back = screen.getByRole('button', { name: 'Back' })
    expect(back).toHaveClass('tap44')
    // Arrived from inside the app (router history depth 1).
    window.history.replaceState({ idx: 1 }, '')
    fireEvent.click(back)
    expect(navigateSpy).toHaveBeenCalledWith(-1)
    window.history.replaceState(null, '')
  })

  it('opened straight from a shared link, Back goes to Explore instead of leaving the app', () => {
    mockUsePack.mockReturnValue({ data: makePack(), isLoading: false, isError: false })
    renderPage()
    window.history.replaceState(null, '')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(navigateSpy).toHaveBeenCalledWith('/explore')
    expect(navigateSpy).not.toHaveBeenCalledWith(-1)
  })
})

describe('PackDetailPage unavailable and empty copy', () => {
  it('shows neutral copy when the pack cannot be loaded', () => {
    mockUsePack.mockReturnValue({ data: undefined, isLoading: false, isError: true })
    renderPage()
    expect(screen.getByText('This pack is unavailable.')).toBeInTheDocument()
    expect(screen.queryByText(/language/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Adjust the joke languages/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Back to library/ })).toHaveAttribute('href', '/library')
  })

  it('shows the same notice, and no Start reading, when the pack has no jokes', () => {
    mockUsePack.mockReturnValue({ data: makePack({ jokes: [], joke_count: 0 }), isLoading: false, isError: false })
    renderPage()
    expect(screen.getByRole('status')).toHaveTextContent('This pack is unavailable.')
    expect(screen.queryByRole('button', { name: /Start reading/ })).not.toBeInTheDocument()
    expect(screen.queryAllByTestId('pack-entry')).toHaveLength(0)
  })
})

describe('PackDetailPage progress for anonymous readers', () => {
  it('opens the joke without posting progress (which would 401)', () => {
    isAuthenticatedMock.mockReturnValue(false)
    mockUsePack.mockReturnValue({ data: makePack(), isLoading: false, isError: false })
    renderPage()
    fireEvent.click(screen.getByRole('link', { name: 'Open joke 01' }))
    expect(screen.getByText('Joke detail page')).toBeInTheDocument()
    expect(recordProgressSpy).not.toHaveBeenCalled()
  })

  it('Start reading opens the first joke without posting progress', () => {
    isAuthenticatedMock.mockReturnValue(false)
    mockUsePack.mockReturnValue({ data: makePack(), isLoading: false, isError: false })
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Start reading/ }))
    expect(navigateSpy).toHaveBeenCalledWith('/jokes/130?source=pack')
    expect(recordProgressSpy).not.toHaveBeenCalled()
  })
})
