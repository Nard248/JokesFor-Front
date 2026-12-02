/**
 * ProfileMenu tests.
 *
 * Strategy:
 *  - useAuth and useLogout are mocked (vi.mock) to avoid real auth context.
 *  - useNavigate is mocked so logout navigation doesn't fail.
 *  - Wrapped in MemoryRouter because ProfileMenu uses <Link>.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const { authUser, identity } = vi.hoisted(() => ({
  authUser: { current: {} as Record<string, unknown> },
  identity: { current: undefined as unknown },
}))

// ── Mock useAuth + useLogout ──────────────────────────────────────────────────
vi.mock('@/features/auth', () => ({
  useAuth: () => ({
    user: authUser.current,
    isAuthenticated: true,
    isLoading: false,
  }),
  useLogout: () => ({
    mutate: vi.fn(),
    isPending: false,
  }),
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
    useNavigate: () => vi.fn(),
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
})

describe('ProfileMenu', () => {
  it('renders a "Creator Studio" link pointing to /create', () => {
    renderMenu()
    const link = screen.getByRole('menuitem', { name: /creator studio/i })
    expect(link).toBeInTheDocument()
    expect(link.getAttribute('href')).toBe('/create')
  })

  it('renders the standard nav items: View profile, Your library, Settings', () => {
    renderMenu()
    expect(screen.getByRole('menuitem', { name: /view profile/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /your library/i })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /settings/i })).toBeInTheDocument()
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
    // The signed-in email may appear once as the account line, never as the name or a handle.
    expect(screen.getAllByText('ani@overnight.invalid')).toHaveLength(1)
    expect(screen.queryByText('@ani@overnight.invalid')).toBeNull()
  })
})
