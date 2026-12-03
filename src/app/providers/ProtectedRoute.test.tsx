import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router'

const authState = vi.hoisted(() => ({ isAuthenticated: false, isLoading: false }))

vi.mock('@/features/auth', () => ({
  useAuth: () => authState,
}))

import { ProtectedRoute } from './ProtectedRoute'

function Where() {
  const location = useLocation()
  return <div data-testid="where">{location.pathname + location.search}</div>
}

function renderAt(url: string) {
  const guarded = (
    <ProtectedRoute>
      <div>private-page</div>
    </ProtectedRoute>
  )
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/create" element={guarded} />
        <Route path="/create/*" element={guarded} />
        <Route path="/creators-guide" element={guarded} />
        <Route path="/settings" element={guarded} />
        <Route path="/login" element={<Where />} />
        <Route path="/register" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute — where an anonymous visitor is sent (D-06)', () => {
  beforeEach(() => {
    authState.isAuthenticated = false
    authState.isLoading = false
  })

  it('sends /create/new to registration with the Studio path as returnTo', () => {
    renderAt('/create/new')
    expect(screen.getByTestId('where').textContent).toBe('/register?returnTo=%2Fcreate%2Fnew')
  })

  it('sends /create to registration too', () => {
    renderAt('/create')
    expect(screen.getByTestId('where').textContent).toBe('/register?returnTo=%2Fcreate')
  })

  it('keeps sign-in for other protected pages', () => {
    renderAt('/settings?tab=privacy')
    expect(screen.getByTestId('where').textContent).toBe('/login?returnTo=%2Fsettings%3Ftab%3Dprivacy')
  })

  it('does not treat a path that only starts with "create" as the Studio', () => {
    renderAt('/creators-guide')
    expect(screen.getByTestId('where').textContent).toBe('/login?returnTo=%2Fcreators-guide')
  })

  it('renders the page for a signed-in user', () => {
    authState.isAuthenticated = true
    renderAt('/create/new')
    expect(screen.getByText('private-page')).toBeInTheDocument()
  })
})
