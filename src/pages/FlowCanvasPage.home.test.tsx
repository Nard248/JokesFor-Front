/**
 * Signed-in home (/flow-canvas) regressions from the 2026-12-02 overnight pass
 * (WP-07). Every data hook is mocked; each test sets only what it needs.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

const m = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  identity: undefined as unknown,
  today: {} as Record<string, unknown>,
}))

vi.mock('@/features/auth', () => ({ useAuth: () => ({ user: m.user }) }))
vi.mock('@/features/profile', () => ({ usePublicIdentity: () => ({ data: m.identity }) }))
vi.mock('@/components/FlowAppShell', () => ({ FlowAppShell: ({ children }: { children: ReactNode }) => <>{children}</> }))
vi.mock('@/features/insights', () => ({ useTodayAugmented: () => m.today, useTomorrowTeaser: () => ({}), useTasteProfile: () => ({}) }))
vi.mock('@/features/streak', () => ({ useStreak: () => ({}) }))
vi.mock('@/features/mystery-box', () => ({ useRollMysteryBox: () => ({ mutate: vi.fn(), isPending: false }) }))
vi.mock('@/features/packs', () => ({ useFeaturedPack: () => ({}), usePacksInProgress: () => ({}) }))
vi.mock('@/features/jokes', () => ({ useJokeSearch: () => ({}) }))
vi.mock('@/features/saved-jokes', () => ({ useSaveJoke: () => ({ mutate: vi.fn() }) }))
vi.mock('@/features/daily-joke', () => ({ useDailyJokeHistory: () => ({}) }))
vi.mock('@/features/trending', () => ({ useTopJokesters: () => ({}) }))

import { FlowCanvasPage } from './FlowCanvasPage'

const newStudent = { first_name: '', username: 'ani.karapetyan.2026@overnight.invalid', email: 'ani.karapetyan.2026@overnight.invalid' }

function renderHome() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <FlowCanvasPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  m.user = newStudent
  m.identity = undefined
  m.today = {}
})

describe('home greeting (VIS-001)', () => {
  it('greets a new student by their chosen display name, never by email', () => {
    m.identity = { display_name: 'Ani', handle: null, name: 'Ani', username: '@user7' }
    renderHome()
    const greeting = screen.getByText(/^Good (morning|afternoon|evening),/).closest('h1, h2')!
    expect(greeting.textContent).toContain('Ani.')
    expect(greeting.textContent).not.toContain('@')
  })

  it('omits the name instead of showing the email-shaped username', () => {
    m.identity = { display_name: '', handle: null, name: 'user_7', username: '@user7' }
    const { container } = renderHome()
    expect(container.textContent).not.toContain('@overnight.invalid')
    expect(screen.getByText(/^Good$/, { selector: 'h1, h2' }).textContent).toMatch(/^Good (morning|afternoon|evening)\.$/)
  })

  it('lets a long name wrap instead of widening the page', () => {
    m.identity = { display_name: 'Anahit-Karapetyan-Sargsyan-Hovhannisyan', handle: null, name: '', username: '' }
    renderHome()
    const greeting = screen.getByText(/^Good (morning|afternoon|evening),/).closest('h1, h2') as HTMLElement
    expect(greeting.style.overflowWrap).toBe('anywhere')
    expect((greeting.parentElement as HTMLElement).style.minWidth).toMatch(/^0(px)?$/)
  })
})
