/**
 * Redirects added by DWP-13 (D-05 save model, D-19 support contact), run
 * against the real route table, the real ProtectedRoute and the real flag
 * (FEATURES.readerCollections = false). routes.test.tsx covers the flag-on
 * table.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

const mockUseAuth = vi.fn()
vi.mock('@/features/auth', () => ({ useAuth: () => mockUseAuth() }))

function Probe({ id }: { id: string }) {
  const { pathname, search } = useLocation()
  return <div data-testid={id}>{pathname + search}</div>
}

vi.mock('@/pages/LibraryPage', () => ({ LibraryPage: () => <Probe id="page-library" /> }))
vi.mock('@/pages/FlowCanvasPage', () => ({ FlowCanvasPage: () => <Probe id="page-today" /> }))
vi.mock('@/pages/LoginPage', () => ({ LoginPage: () => <Probe id="page-login" /> }))
vi.mock('@/pages/FavoritesPage', () => ({ FavoritesPage: () => <div data-testid="page-favorites" /> }))
vi.mock('@/pages/CollectionsPage', () => ({ CollectionsPage: () => <div data-testid="page-collections" /> }))
vi.mock('@/pages/CollectionDetailPage', () => ({ CollectionDetailPage: () => <div data-testid="page-collection-detail" /> }))
// The eager pages pull in heavy trees; the redirects never land on them.
vi.mock('@/pages/LandingPage', () => ({ LandingPage: () => <div data-testid="page-landing" /> }))
vi.mock('@/pages/ExplorePage', () => ({ ExplorePage: () => <div data-testid="page-explore" /> }))
vi.mock('@/pages/JokeDetailPage', () => ({ JokeDetailPage: () => <div data-testid="page-joke" /> }))
vi.mock('@/pages/NotFoundPage', () => ({ NotFoundPage: () => <div data-testid="page-not-found" /> }))
vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))

import { routes } from './routeConfig'
import { FEATURES } from '@/lib/features'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <HelmetProvider>
      <RouterProvider router={router} />
    </HelmetProvider>,
  )
}

function signIn(isAuthenticated: boolean) {
  mockUseAuth.mockReturnValue({ isAuthenticated, isLoading: false, user: isAuthenticated ? { id: 1 } : null })
}

beforeEach(() => {
  vi.clearAllMocks()
  signIn(true)
})

describe('reader collections are flagged off (D-05)', () => {
  it('the flag ships off', () => {
    expect(FEATURES.readerCollections).toBe(false)
  })

  it.each(['/favorites', '/collections', '/collections/5'])('%s lands on Saved (/library)', async (path) => {
    renderAt(path)
    expect((await screen.findByTestId('page-library')).textContent).toBe('/library')
    expect(screen.queryByTestId('page-favorites')).toBeNull()
    expect(screen.queryByTestId('page-collections')).toBeNull()
    expect(screen.queryByTestId('page-collection-detail')).toBeNull()
  })
})

describe('/notifications deep link', () => {
  it('signed in: opens Today with ?notifications=open', async () => {
    renderAt('/notifications')
    expect((await screen.findByTestId('page-today')).textContent).toBe('/flow-canvas?notifications=open')
  })

  it('signed out: goes to sign-in and comes back to /notifications', async () => {
    signIn(false)
    renderAt('/notifications')
    expect((await screen.findByTestId('page-login')).textContent).toBe('/login?returnTo=%2Fnotifications')
  })
})

describe('/support (D-19)', () => {
  it('renders the support page for an anonymous visitor', async () => {
    signIn(false)
    renderAt('/support')
    expect(await screen.findByRole('heading', { level: 1, name: 'Help and support' })).toBeInTheDocument()
  })
})
