import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

// ── Navigation ───────────────────────────────────────────────────────────────
const navigateSpy = vi.fn()
vi.mock('react-router', async (orig) => ({
  ...(await orig<typeof import('react-router')>()),
  useNavigate: () => navigateSpy,
  useParams: () => ({ slug: 'office-banter-tuesday' }),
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
vi.mock('@/features/saved-jokes', () => ({ useSaveJoke: () => ({ mutate: vi.fn() }) }))
vi.mock('@/features/telemetry', () => ({
  useImpression: () => ({ current: null }),
  useDwell: () => ({ current: null }),
  recordShare: vi.fn(),
}))
vi.mock('@/lib/telemetry', () => ({ trackReveal: vi.fn() }))
vi.mock('@/features/auth', () => ({ useAuth: () => ({ isAuthenticated: false, user: null }) }))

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
      <MemoryRouter>
        <PackDetailPage />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

beforeEach(() => {
  navigateSpy.mockReset()
  recordProgressSpy.mockReset()
  reactSpy.mockReset()
  mockUsePack.mockReset()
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
