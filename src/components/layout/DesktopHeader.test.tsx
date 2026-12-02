import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const { auth, identity } = vi.hoisted(() => ({
  auth: { current: {} as Record<string, unknown> },
  identity: { current: undefined as unknown },
}))

vi.mock('@/features/auth', () => ({ useAuth: () => auth.current }))
vi.mock('@/features/profile', () => ({ usePublicIdentity: () => ({ data: identity.current }) }))

import { DesktopHeader } from './DesktopHeader'

const newStudent = { first_name: '', last_name: '', username: 'ani@overnight.invalid', email: 'ani@overnight.invalid' }

beforeEach(() => {
  auth.current = { user: newStudent, isAuthenticated: true }
  identity.current = { display_name: 'Ani', handle: 'ani_k', name: 'Ani', username: '@ani_k' }
})

function renderHeader() {
  return render(<MemoryRouter><DesktopHeader /></MemoryRouter>)
}

describe('DesktopHeader account avatar', () => {
  it('labels the avatar with the display name and @handle, never the email', () => {
    const { container } = renderHeader()
    expect(screen.getByText('Ani @ani_k')).toBeInTheDocument()
    expect(screen.getByText('A')).toBeInTheDocument()
    expect(container.textContent).not.toContain('@overnight.invalid')
  })

  it('shows no email when the student has no display name or first name', () => {
    identity.current = { display_name: '', handle: null, name: 'user_7', username: '@user7' }
    const { container } = renderHeader()
    expect(screen.getByText('Your account')).toBeInTheDocument()
    expect(container.textContent).not.toContain('@overnight.invalid')
  })

  it('shows Sign In for anonymous visitors', () => {
    auth.current = { user: null, isAuthenticated: false }
    renderHeader()
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })
})
