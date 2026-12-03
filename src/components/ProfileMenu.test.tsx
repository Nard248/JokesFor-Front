/**
 * ProfileMenu tests.
 *
 * Strategy:
 *  - useAuth and useLogout are mocked (vi.mock) to avoid real auth context.
 *  - useNavigate is mocked so logout navigation doesn't fail.
 *  - Wrapped in MemoryRouter because ProfileMenu uses <Link>.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const { authUser, identity, logout, navigate } = vi.hoisted(() => ({
  authUser: { current: {} as Record<string, unknown> },
  identity: { current: undefined as unknown },
  logout: { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false },
  navigate: vi.fn(),
}))

// ── Mock useAuth + useLogout ──────────────────────────────────────────────────
vi.mock('@/features/auth', () => ({
  useAuth: () => ({
    user: authUser.current,
    isAuthenticated: true,
    isLoading: false,
  }),
  useLogout: () => logout,
}))

// ── Mock the public identity (GET /users/me/profile/) ─────────────────────────
vi.mock('@/features/profile', () => ({
  usePublicIdentity: () => ({ data: identity.current }),
}))

// ── Mock useNavigate ──────────────────────────────────────────────────────────
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return {
    ...actual,
    useNavigate: () => navigate,
  }
})

import { ProfileMenu } from './ProfileMenu'

function renderMenu() {
  return render(
    <MemoryRouter>
      <ProfileMenu onClose={vi.fn()} />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  authUser.current = { first_name: 'Jane', username: 'janedev', email: 'jane@example.com' }
  identity.current = undefined
  logout.mutateAsync.mockResolvedValue(undefined)
})

describe('ProfileMenu', () => {
  it('renders a "Creator Studio" link pointing to /create', () => {
    renderMenu()
    const link = screen.getByRole('menuitem', { name: /creator studio/i })
    expect(link).toBeInTheDocument()
    expect(link.getAttribute('href')).toBe('/create')
  })

  it('renders the standard nav items: View profile, Saved, Settings', () => {
    renderMenu()
    expect(screen.getByRole('menuitem', { name: /view profile/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /^saved$/i })).toHaveAttribute('href', '/library')
    expect(screen.getByRole('menuitem', { name: /settings/i })).toBeInTheDocument()
  })

  it('links to Help and support so /support is reachable without typing the URL', () => {
    renderMenu()
    expect(screen.getByRole('menuitem', { name: /help and support/i })).toHaveAttribute('href', '/support')
  })

  it('renders Sign out button', () => {
    renderMenu()
    // The sign-out button contains an SVG + text node; query by text content
    expect(screen.getByText(/sign out/i)).toBeInTheDocument()
  })

  it('shows the display name and @handle, not the email-shaped username (VIS-001)', () => {
    authUser.current = { first_name: '', username: 'ani@overnight.invalid', email: 'ani@overnight.invalid' }
    identity.current = { display_name: 'Ani', handle: 'ani_k', name: 'Ani', username: '@ani_k' }
    renderMenu()
    expect(screen.getByText('Ani')).toBeInTheDocument()
    expect(screen.getByText('@ani_k')).toBeInTheDocument()
    expect(screen.queryByText(/@ani@overnight/)).toBeNull()
  })

  it('never uses the email as the name when no display name is set', () => {
    authUser.current = { first_name: '', username: 'ani@overnight.invalid', email: 'ani@overnight.invalid' }
    identity.current = { display_name: '', handle: null, name: 'user_7', username: '@user7' }
    renderMenu()
    expect(screen.getByText('Your account')).toBeInTheDocument()
    // Without a handle the identity line is the public @username /profile
    // shows, never the email (COPY-002).
    expect(screen.getByText('@user7')).toBeInTheDocument()
    expect(screen.queryByText(/ani@overnight\.invalid/)).toBeNull()
  })

  it('omits the identity line instead of showing the email when no public username is known', () => {
    authUser.current = { first_name: 'Ani', username: 'ani@overnight.invalid', email: 'ani@overnight.invalid' }
    identity.current = undefined
    renderMenu()
    expect(screen.getByText('Ani')).toBeInTheDocument()
    expect(screen.queryByText(/ani@overnight\.invalid/)).toBeNull()
  })

  it('signs out to "/" even though clearing the session unmounts the menu (UXR-023)', async () => {
    let finish!: () => void
    logout.mutateAsync.mockReturnValue(new Promise<void>((resolve) => { finish = resolve }))
    const onClose = vi.fn()
    const view = render(<MemoryRouter><ProfileMenu onClose={onClose} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('menuitem', { name: /sign out/i }))
    expect(logout.mutateAsync).toHaveBeenCalledTimes(1)
    expect(navigate).not.toHaveBeenCalled()
    // The protected page redirects and unmounts the menu before the request settles.
    view.unmount()
    await act(async () => { finish() })
    expect(navigate).toHaveBeenCalledWith('/', { replace: true })
    expect(onClose).toHaveBeenCalled()
  })

  it('still lands on "/" when the logout request fails', async () => {
    logout.mutateAsync.mockRejectedValue(new Error('network'))
    renderMenu()
    await act(async () => { fireEvent.click(screen.getByRole('menuitem', { name: /sign out/i })) })
    expect(navigate).toHaveBeenCalledWith('/', { replace: true })
  })
})
