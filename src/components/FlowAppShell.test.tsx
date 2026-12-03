/**
 * FlowAppShell tests — entry-point assertions.
 *
 * Strategy:
 *  - useAuth is mocked (via vi.mock) so the component doesn't need real auth
 *    context; we can flip isAuthenticated on/off per test.
 *  - useStreak is mocked to return no data (avoiding HTTP calls).
 *  - useUnseenSubmissionChange is mocked to control dot visibility.
 *  - Wrapped in MemoryRouter because FlowAppShell uses <Link> and useLocation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render as rtlRender, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement, ReactNode } from 'react'

// The shell reads the public identity (display name) for the avatar initial.
type Identity = { display_name: string; handle: string | null; name: string; username: string }
const mockIdentityGet = vi.fn((): Promise<Identity> => Promise.resolve({ display_name: '', handle: null, name: '', username: '' }))
vi.mock('@/lib/api-adapter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-adapter')>()),
  accountIdentityAdapter: { get: () => mockIdentityGet(), update: vi.fn() },
}))

function render(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return rtlRender(ui, { wrapper })
}

// ── Mock useAuth ─────────────────────────────────────────────────────────────
const mockUseAuth = vi.fn()
vi.mock('@/features/auth', () => ({
  useAuth: () => mockUseAuth(),
}))

// ── Mock useStreak ────────────────────────────────────────────────────────────
vi.mock('@/features/streak', () => ({
  useStreak: () => ({ data: null }),
}))

// ── Mock useBreakpoint (default: wide desktop) so we can flip mobile/desktop per test ─
// Wide desktop (≥1366) shows every nav item inline; setLaptop() is the 1024–1365
// band where the secondary items fold into "More".
const mockUseBreakpoint = vi.fn(() => ({ isMobile: false, isTablet: false, isDesktop: true, width: 1440 }))
vi.mock('@/hooks/useBreakpoint', () => ({
  useBreakpoint: () => mockUseBreakpoint(),
  BREAKPOINTS: { mobile: 640, desktop: 1024 },
}))
const setDesktop = () => mockUseBreakpoint.mockReturnValue({ isMobile: false, isTablet: false, isDesktop: true, width: 1440 })
const setLaptop = () => mockUseBreakpoint.mockReturnValue({ isMobile: false, isTablet: false, isDesktop: true, width: 1280 })
const setTablet = () => mockUseBreakpoint.mockReturnValue({ isMobile: false, isTablet: true, isDesktop: false, width: 768 })
const setMobile = () => mockUseBreakpoint.mockReturnValue({ isMobile: true, isTablet: false, isDesktop: false, width: 375 })

// ── Mock useUnreadCount (avoids needing a QueryClientProvider) ─────────────────
vi.mock('@/features/notifications', () => ({
  useUnreadCount: () => ({ data: 0 }),
}))

// ── Stub the freemium nudge (its useDailyReads/useQuery would need a provider) ──


// ── Mock useUnseenSubmissionChange ────────────────────────────────────────────
const mockUseUnseenSubmissionChange = vi.fn(() => false)
vi.mock('@/features/create/store', () => ({
  useCreatorStore: () => ({ lastSeenAt: 0, markSeen: vi.fn() }),
  useUnseenSubmissionChange: () => mockUseUnseenSubmissionChange(),
}))

// ── Mock ProfileMenu + NotificationsPanel to avoid their own deps ─────────────
vi.mock('./ProfileMenu', () => ({
  ProfileMenu: () => <div data-testid="profile-menu" />,
}))
vi.mock('./NotificationsPanel', () => ({
  NotificationsPanel: () => <div data-testid="notifications-panel" />,
}))

import { FlowAppShell, type FlowNavKey } from './FlowAppShell'

function renderShell(isAuthenticated: boolean) {
  mockUseAuth.mockReturnValue({
    user: isAuthenticated ? { first_name: 'Test', username: 'testuser', email: 'test@example.com' } : null,
    isAuthenticated,
    isLoading: false,
  })
  return render(
    <MemoryRouter>
      <FlowAppShell>
        <div>content</div>
      </FlowAppShell>
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  setDesktop() // default; individual tests opt into tablet/mobile
})

describe('FlowAppShell', () => {
  it('renders the + link pointing to /create when authenticated', () => {
    renderShell(true)
    const link = screen.getByRole('link', { name: /submit a joke/i })
    expect(link).toBeInTheDocument()
    expect(link.getAttribute('href')).toBe('/create')
  })

  it('does NOT render the + link when unauthenticated', () => {
    renderShell(false)
    expect(screen.queryByRole('link', { name: /submit a joke/i })).toBeNull()
  })

  it('renders children content', () => {
    renderShell(true)
    expect(screen.getByText('content')).toBeInTheDocument()
  })

  it('exposes nav links for Trending and Daily (reachable from the canonical shell)', () => {
    renderShell(true)
    expect(screen.getByRole('link', { name: 'Trending' }).getAttribute('href')).toBe('/trending')
    expect(screen.getByRole('link', { name: 'Daily' }).getAttribute('href')).toBe('/daily')
    // Existing entries still present.
    expect(screen.getByRole('link', { name: 'Explore' }).getAttribute('href')).toBe('/explore')
    expect(screen.getByRole('link', { name: 'Saved' }).getAttribute('href')).toBe('/library')
  })

  it('has no Favorites nav item (Save goes to the Library; Favorites was a permanent dead end)', () => {
    renderShell(true)
    expect(screen.queryByRole('link', { name: 'Favorites' })).toBeNull()
    setMobile()
    renderShell(true)
    expect(screen.queryByRole('link', { name: 'Favorites' })).toBeNull()
  })

  it('active is optional — renders without active prop and no nav item is highlighted', () => {
    // Just checks it doesn't throw when active is undefined
    mockUseAuth.mockReturnValue({ user: null, isAuthenticated: false, isLoading: false })
    expect(() =>
      render(
        <MemoryRouter>
          <FlowAppShell>
            <span>ok</span>
          </FlowAppShell>
        </MemoryRouter>
      )
    ).not.toThrow()
  })
})

describe('FlowAppShell — creator dot', () => {
  it('renders creator-dot when authenticated and useUnseenSubmissionChange returns true', () => {
    mockUseUnseenSubmissionChange.mockReturnValue(true)
    mockUseAuth.mockReturnValue({
      user: { first_name: 'Test', username: 'testuser', email: 'test@example.com' },
      isAuthenticated: true,
      isLoading: false,
    })

    render(
      <MemoryRouter>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )

    expect(screen.getByTestId('creator-dot')).toBeInTheDocument()
  })

  it('announces the status update in the + link name and hides the colour-only dot', () => {
    mockUseUnseenSubmissionChange.mockReturnValue(true)
    renderShell(true)
    const dot = screen.getByTestId('creator-dot')
    expect(dot).toHaveAttribute('aria-hidden', 'true')
    expect(dot).not.toHaveAttribute('aria-label')
    expect(screen.getByRole('link', { name: 'Submit a joke (new submission status update)' })).toHaveAttribute('href', '/create')
  })

  it('keeps the plain + link name when there is no status update', () => {
    mockUseUnseenSubmissionChange.mockReturnValue(false)
    renderShell(true)
    expect(screen.getByRole('link', { name: 'Submit a joke' })).toBeInTheDocument()
  })

  it('does NOT render creator-dot when useUnseenSubmissionChange returns false', () => {
    mockUseUnseenSubmissionChange.mockReturnValue(false)
    mockUseAuth.mockReturnValue({
      user: { first_name: 'Test', username: 'testuser', email: 'test@example.com' },
      isAuthenticated: true,
      isLoading: false,
    })

    render(
      <MemoryRouter>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )

    expect(screen.queryByTestId('creator-dot')).toBeNull()
  })

  it('does NOT render creator-dot for unauthenticated users even if hook returns true', () => {
    mockUseUnseenSubmissionChange.mockReturnValue(true)
    mockUseAuth.mockReturnValue({
      user: null,
      isAuthenticated: false,
      isLoading: false,
    })

    render(
      <MemoryRouter>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )

    expect(screen.queryByTestId('creator-dot')).toBeNull()
  })
})

describe('FlowAppShell — responsive navigation', () => {
  function renderAt(isAuthenticated = true) {
    mockUseAuth.mockReturnValue({
      user: isAuthenticated ? { first_name: 'Test', username: 'testuser', email: 'test@example.com' } : null,
      isAuthenticated,
      isLoading: false,
    })
    return render(
      <MemoryRouter>
        <FlowAppShell active="today">
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
  }

  it('desktop: renders the top nav and NOT the mobile bottom tab bar', () => {
    setDesktop()
    renderAt(true)
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Primary' })).toBeNull()
    // Full destination set present in the top nav.
    expect(screen.getByRole('link', { name: 'Trending' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Daily' })).toBeInTheDocument()
  })

  it('mobile: renders the bottom tab bar and hides the top nav', () => {
    setMobile()
    renderAt(true)
    const bottom = screen.getByRole('navigation', { name: 'Primary' })
    expect(bottom).toBeInTheDocument()
    // Top nav (and its unique items like "Trending") is gone on mobile.
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Trending' })).toBeNull()
    // Primary destinations are present as bottom-tab links.
    for (const name of ['Today', 'Explore', 'Search', 'Saved', 'Profile']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    }
  })

  it('mobile (anonymous): shows a "Sign in" tab instead of "Profile"', () => {
    setMobile()
    renderAt(false)
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Profile' })).toBeNull()
  })

  it('tablet: keeps the top nav (no bottom tab bar)', () => {
    setTablet()
    renderAt(true)
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Primary' })).toBeNull()
  })
})

describe('FlowAppShell — joke-language picker placement', () => {
  function renderActive(active: FlowNavKey | undefined, showContentSelection?: boolean) {
    mockUseAuth.mockReturnValue({
      user: { first_name: 'Test', username: 'testuser', email: 'test@example.com' },
      isAuthenticated: true,
      isLoading: false,
    })
    return render(
      <MemoryRouter>
        <FlowAppShell active={active} showContentSelection={showContentSelection}>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
  }
  const picker = () => screen.queryByRole('button', { name: /joke languages/i })

  it.each<FlowNavKey>(['today', 'explore', 'search', 'trending', 'daily'])('shows the picker on the %s surface', (active) => {
    renderActive(active)
    expect(picker()).toBeInTheDocument()
  })

  it.each<FlowNavKey>(['studio', 'communities', 'library', 'favorites'])('hides the picker on the %s surface, whose content it does not scope', (active) => {
    renderActive(active)
    expect(picker()).toBeNull()
  })

  it('hides the picker when no surface is active (editor, format picker, submission view)', () => {
    renderActive(undefined)
    expect(picker()).toBeNull()
  })

  it('shows the picker on an unscoped surface that opts in (pack detail)', () => {
    renderActive('library', true)
    expect(picker()).toBeInTheDocument()
  })
})

describe('FlowAppShell — one active nav item, derived from the path', () => {
  function renderPath(path: string, opts: { active?: FlowNavKey; isAuthenticated?: boolean } = {}) {
    const isAuthenticated = opts.isAuthenticated ?? true
    mockUseAuth.mockReturnValue({
      user: isAuthenticated ? { first_name: 'Test', username: 'testuser', email: 'test@example.com' } : null,
      isAuthenticated,
      isLoading: false,
    })
    return render(
      <MemoryRouter initialEntries={[path]}>
        <FlowAppShell active={opts.active}>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
  }
  const currentLinks = () =>
    Array.from(document.querySelectorAll('[aria-current="page"]')).map((el) => el.textContent)

  it('mobile /profile: only Profile is current, even when the page passes active="library"', () => {
    setMobile()
    renderPath('/profile', { active: 'library' })
    expect(currentLinks()).toEqual(['Profile'])
  })

  it.each(['/settings', '/settings/billing'])('mobile %s maps to Profile, not Library', (path) => {
    setMobile()
    renderPath(path, { active: 'library' })
    expect(currentLinks()).toEqual(['Profile'])
  })

  it.each([
    ['/jokes/1?source=explore', 'Explore'],
    ['/jokes/1?source=search', 'Search'],
    ['/jokes/1?source=saved', 'Saved'],
  ])('mobile %s maps to %s (not Today)', (path, label) => {
    setMobile()
    renderPath(path, { active: 'today' })
    expect(currentLinks()).toEqual([label])
  })

  it.each(['/jokes/1', '/jokes/1?source=pack', '/packs/office-banter-tuesday', '/creators/3450'])(
    'mobile %s lights no tab', (path) => {
      setMobile()
      renderPath(path, { active: 'today' })
      expect(currentLinks()).toEqual([])
    },
  )

  it.each([
    ['/flow-canvas', 'Today'],
    ['/explore', 'Explore'],
    ['/search', 'Search'],
    ['/library', 'Saved'],
    ['/collections/4', 'Saved'],
    ['/favorites', 'Saved'],
  ])('mobile %s maps to %s', (path, label) => {
    setMobile()
    renderPath(path)
    expect(currentLinks()).toEqual([label])
  })

  it.each([
    ['/create', 'Studio'],
    ['/create/insights', 'Studio'],
    ['/explore', 'Explore'],
    ['/communities/work', 'Communities'],
    ['/library', 'Saved'],
    ['/jokes/1?source=explore', 'Explore'],
  ])('desktop %s: exactly one current item, %s', (path, label) => {
    setDesktop()
    renderPath(path, { active: 'library' })
    expect(currentLinks()).toEqual([label])
  })

  it('desktop /settings: no top-nav item claims the page (account pages live under the avatar)', () => {
    setDesktop()
    renderPath('/settings', { active: 'library' })
    expect(currentLinks()).toEqual([])
  })

  it('falls back to the page-passed active key on a route the table does not know', () => {
    setDesktop()
    renderPath('/legacy/trending', { active: 'explore' })
    expect(currentLinks()).toEqual(['Explore'])
  })
})

describe('FlowAppShell — anonymous Today', () => {
  function renderAnon(path = '/explore') {
    mockUseAuth.mockReturnValue({ user: null, isAuthenticated: false, isLoading: false })
    return render(
      <MemoryRouter initialEntries={[path]}>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
  }

  it('mobile: the anonymous Today tab links to the public /daily page, not the sign-in-only /flow-canvas', () => {
    setMobile()
    renderAnon()
    expect(screen.getByRole('link', { name: 'Today' }).getAttribute('href')).toBe('/daily')
  })

  it('mobile: on /daily the anonymous Today tab is the current one', () => {
    setMobile()
    renderAnon('/daily')
    expect(screen.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  })

  it('desktop: anonymous Today links to /daily and there is no duplicate Daily item', () => {
    setDesktop()
    renderAnon('/daily')
    const today = screen.getByRole('link', { name: 'Today' })
    expect(today.getAttribute('href')).toBe('/daily')
    expect(today).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: 'Daily' })).toBeNull()
  })

  it('signed in: Today still links to /flow-canvas', () => {
    setMobile()
    mockUseAuth.mockReturnValue({ user: { first_name: 'Test', username: 't', email: 't@x.test' }, isAuthenticated: true, isLoading: false })
    render(
      <MemoryRouter>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
    expect(screen.getByRole('link', { name: 'Today' }).getAttribute('href')).toBe('/flow-canvas')
  })
})

describe('FlowAppShell — narrow desktop/tablet nav folds into More (no wrapped header)', () => {
  function renderAt(path: string) {
    mockUseAuth.mockReturnValue({
      user: { first_name: 'Test', username: 'testuser', email: 'test@example.com' },
      isAuthenticated: true,
      isLoading: false,
    })
    return render(
      <MemoryRouter initialEntries={[path]}>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
  }
  const main = () => screen.getByRole('navigation', { name: 'Main' })

  const setWideTablet = () => mockUseBreakpoint.mockReturnValue({ isMobile: false, isTablet: true, isDesktop: false, width: 900 })
  it.each([['laptop 1280', setLaptop], ['tablet 900', setWideTablet]])(
    '%s: Communities, Trending and Daily move into a closed More menu; the nav never wraps',
    (_label, setSize) => {
      setSize()
      renderAt('/explore')
      expect(main().style.flexWrap).toBe('nowrap')
      for (const name of ['Today', 'Explore', 'Search', 'Saved', 'Studio']) {
        expect(screen.getByRole('link', { name })).toBeInTheDocument()
      }
      for (const name of ['Communities', 'Trending', 'Daily']) {
        expect(screen.queryByRole('link', { name })).toBeNull()
      }
      const more = screen.getByRole('button', { name: 'More' })
      expect(more).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(more)
      expect(more).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByRole('link', { name: 'Trending' }).getAttribute('href')).toBe('/trending')
      expect(screen.getByRole('link', { name: 'Communities' }).getAttribute('href')).toBe('/communities')
      expect(screen.getByRole('link', { name: 'Daily' }).getAttribute('href')).toBe('/daily')
    },
  )

  it('Escape closes the More menu and returns focus to the button', () => {
    setLaptop()
    renderAt('/explore')
    const more = screen.getByRole('button', { name: 'More' })
    fireEvent.click(more)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('link', { name: 'Trending' })).toBeNull()
    expect(document.activeElement).toBe(more)
  })

  it('on a folded section the current link sits inside More (still exactly one current item)', () => {
    setLaptop()
    renderAt('/trending')
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(0)
    // The closed More button names the current page for screen readers (r1a v2).
    fireEvent.click(screen.getByRole('button', { name: 'More , current page: Trending' }))
    const current = Array.from(document.querySelectorAll('[aria-current="page"]')).map((el) => el.textContent)
    expect(current).toEqual(['Trending'])
  })

  it('narrow tablet (<800): Studio also folds into More and the wordmark stays only as an accessible name', () => {
    mockUseBreakpoint.mockReturnValue({ isMobile: false, isTablet: true, isDesktop: false, width: 700 })
    renderAt('/create')
    expect(screen.queryByRole('link', { name: 'Studio' })).toBeNull()
    expect(screen.getByText('JokesFor')).toHaveClass('sr-only')
    fireEvent.click(screen.getByRole('button', { name: /^More , current page: Studio$/ }))
    expect(screen.getByRole('link', { name: 'Studio' })).toHaveAttribute('aria-current', 'page')
  })

  it('wide desktop (≥1366) shows every item inline and no More button', () => {
    setDesktop()
    renderAt('/explore')
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Communities' })).toBeInTheDocument()
  })
})

describe('FlowAppShell — avatar initial', () => {
  function renderUser(user: { first_name: string; username: string; email: string }) {
    mockUseAuth.mockReturnValue({ user, isAuthenticated: true, isLoading: false })
    return render(
      <MemoryRouter>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
  }
  const avatar = () => screen.getByRole('button', { name: 'Account menu' })

  it('never takes the initial from the email (new accounts: empty first_name, username = email)', async () => {
    renderUser({ first_name: '', username: 'zara@overnight.invalid', email: 'zara@overnight.invalid' })
    await screen.findByRole('button', { name: 'Account menu' })
    expect(avatar().textContent).not.toBe('Z')
    expect(avatar().textContent).toBe('')
    expect(avatar().querySelector('svg')).not.toBeNull()
  })

  it('uses the public display name when there is one', async () => {
    mockIdentityGet.mockResolvedValueOnce({ display_name: 'Maya', handle: 'maya', name: 'Maya', username: '@maya' })
    renderUser({ first_name: '', username: 'xyz@overnight.invalid', email: 'xyz@overnight.invalid' })
    await vi.waitFor(() => expect(avatar().textContent).toBe('M'))
  })

  it('falls back to first_name, then handles non-Latin names', async () => {
    renderUser({ first_name: 'Արամ', username: 'aram@overnight.invalid', email: 'aram@overnight.invalid' })
    expect(avatar().textContent).toBe('Ա')
  })

  it('does not request the identity for anonymous visitors', () => {
    mockUseAuth.mockReturnValue({ user: null, isAuthenticated: false, isLoading: false })
    render(
      <MemoryRouter>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
    expect(mockIdentityGet).not.toHaveBeenCalled()
  })
})

describe('FlowAppShell — content gutter', () => {
  it('gives <main> a gutter of at least 16 px on phones (was clamp(0px, 2vw, 24px) → 7–8 px at 390)', () => {
    setMobile()
    renderShell(true)
    const main = screen.getByRole('main')
    expect(main.style.paddingLeft).toBe('clamp(16px, 2vw, 24px)')
    expect(main.style.paddingRight).toBe('clamp(16px, 2vw, 24px)')
  })
})

describe('FlowAppShell — account pages mark the avatar as the current area (tablet/desktop)', () => {
  function renderAt(path: string) {
    mockUseAuth.mockReturnValue({
      user: { first_name: 'Test', username: 'testuser', email: 'test@example.com' },
      isAuthenticated: true,
      isLoading: false,
    })
    return render(
      <MemoryRouter initialEntries={[path]}>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
      </MemoryRouter>
    )
  }

  it('on /settings/billing the avatar says and shows "you are here"', async () => {
    renderAt('/settings/billing')
    const avatar = await screen.findByRole('button', { name: 'Account menu (you are in your account)' })
    expect(avatar).toHaveAttribute('data-current', 'true')
    expect(avatar.style.boxShadow).toContain('#1A1A1A')
  })

  it('elsewhere the avatar carries no current cue', async () => {
    renderAt('/explore')
    const avatar = await screen.findByRole('button', { name: 'Account menu' })
    expect(avatar).not.toHaveAttribute('data-current')
  })
})

describe('FlowAppShell — "Saved" destination and the notifications deep link (D-05, DWP-13)', () => {
  function LocationProbe() {
    const { pathname, search } = useLocation()
    return <div data-testid="location">{pathname + search}</div>
  }
  function renderAt(path: string, isAuthenticated = true) {
    mockUseAuth.mockReturnValue({
      user: isAuthenticated ? { first_name: 'Test', username: 'testuser', email: 'test@example.com' } : null,
      isAuthenticated,
      isLoading: false,
    })
    return render(
      <MemoryRouter initialEntries={[path]}>
        <FlowAppShell>
          <div>content</div>
        </FlowAppShell>
        <LocationProbe />
      </MemoryRouter>,
    )
  }

  it.each([
    ['desktop', setDesktop],
    ['mobile', setMobile],
  ])('%s: the save destination is labelled "Saved" and there is no Favorites or Library item', (_, setSize) => {
    setSize()
    renderAt('/explore')
    expect(screen.getByRole('link', { name: 'Saved' }).getAttribute('href')).toBe('/library')
    expect(screen.queryByRole('link', { name: 'Favorites' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Library' })).toBeNull()
  })

  it('?notifications=open opens the notifications panel once and removes the param', async () => {
    renderAt('/flow-canvas?notifications=open&tab=x')
    expect(await screen.findByTestId('notifications-panel')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Notifications' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('location').textContent).toBe('/flow-canvas?tab=x')
  })

  it('without the param the panel stays closed', () => {
    renderAt('/flow-canvas')
    expect(screen.queryByTestId('notifications-panel')).toBeNull()
  })

  it('signed out, the param does not open anything', () => {
    renderAt('/flow-canvas?notifications=open', false)
    expect(screen.queryByTestId('notifications-panel')).toBeNull()
  })
})
