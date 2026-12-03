import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'

const authState = vi.hoisted(() => ({ isAuthenticated: true, isLoading: false }))

vi.mock('@/features/auth', () => ({
  useAuth: () => authState,
}))

import { GuestOnlyRoute } from './GuestOnlyRoute'

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route
          path="/login"
          element={
            <GuestOnlyRoute>
              <div>login-form</div>
            </GuestOnlyRoute>
          }
        />
        <Route
          path="/verify-email"
          element={
            <GuestOnlyRoute>
              <div>verify-form</div>
            </GuestOnlyRoute>
          }
        />
        <Route path="/flow" element={<div>onboarding-page</div>} />
        <Route path="/explore" element={<div>explore-page</div>} />
        <Route path="/flow-canvas" element={<div>home-page</div>} />
        <Route path="*" element={<div>other-page</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('GuestOnlyRoute — validated returnTo (ONB-1, D-06)', () => {
  beforeEach(() => {
    authState.isAuthenticated = true
    authState.isLoading = false
  })

  it('renders the guest page for an anonymous visitor', () => {
    authState.isAuthenticated = false
    renderAt('/login?returnTo=%2Fexplore')
    expect(screen.getByText('login-form')).toBeTruthy()
  })

  it('sends a signed-in user to a safe returnTo', () => {
    renderAt('/login?returnTo=%2Fexplore')
    expect(screen.getByText('explore-page')).toBeTruthy()
  })

  it.each(['%2F%2Fevil.com', 'https%3A%2F%2Fevil.com', '%2F%255Cevil.com', '%2Flogin'])(
    'sends a signed-in user with the unsafe returnTo %s to the home feed',
    (value) => {
      renderAt(`/login?returnTo=${value}`)
      expect(screen.getByText('home-page')).toBeTruthy()
    },
  )

  it('sends a signed-in user with no returnTo to the home feed', () => {
    renderAt('/login')
    expect(screen.getByText('home-page')).toBeTruthy()
  })

  it('on /verify-email a just-verified account goes to onboarding (/flow), where VerifyEmailPage also sends it (WP-10 r1b)', () => {
    renderAt('/verify-email?email=a%40b.c')
    expect(screen.getByText('onboarding-page')).toBeTruthy()
  })

  it('on /verify-email a safe returnTo still wins', () => {
    renderAt('/verify-email?returnTo=%2Fexplore')
    expect(screen.getByText('explore-page')).toBeTruthy()
  })
})
