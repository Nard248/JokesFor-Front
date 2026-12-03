/**
 * Routes test — redirect assertions.
 *
 * Strategy:
 *  - Import the exported `routes` array and pass it to createMemoryRouter.
 *  - All page components are mocked as simple divs (avoids pulling in their
 *    full dependency trees — auth store, TanStack Query, etc.).
 *  - ProtectedRoute is mocked to be a passthrough so we can test redirects
 *    without setting up auth state.
 *  - Navigate from react-router is mocked as a lightweight redirect so the
 *    router's internal <Navigate> still works (we import the real one from
 *    react-router inside routes.tsx, but redirect assertions use the real
 *    createMemoryRouter anyway).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'

// ── Mock every page module to a lightweight passthrough ──────────────────────
// Pages are imported per module now (eager ones statically, the rest through
// route `lazy`), so each module path is mocked. `loadedPages` records which
// page modules were actually evaluated, to prove code-splitting (PERF-001).
const loadedPages = vi.hoisted(() => new Set<string>())

vi.mock('@/pages/legal/PrivacyPage', () => {
  loadedPages.add('PrivacyPage')
  return { PrivacyPage: () => <div data-testid="page-privacy" /> }
})
vi.mock('@/pages/legal/TermsPage', () => {
  loadedPages.add('TermsPage')
  return { TermsPage: () => <div data-testid="page-terms" /> }
})
vi.mock('@/pages/legal/CookiePolicyPage', () => {
  loadedPages.add('CookiePolicyPage')
  return { CookiePolicyPage: () => <div data-testid="page-cookie-policy" /> }
})
vi.mock('@/pages/legal/ChildrenPrivacyPage', () => {
  loadedPages.add('ChildrenPrivacyPage')
  return { ChildrenPrivacyPage: () => <div data-testid="page-childrens-privacy" /> }
})
vi.mock('@/pages/LandingPage', () => {
  loadedPages.add('LandingPage')
  return { LandingPage: () => <div data-testid="page-landing" /> }
})
vi.mock('@/pages/SearchPage', () => {
  loadedPages.add('SearchPage')
  return { SearchPage: () => <div data-testid="page-search" /> }
})
vi.mock('@/pages/DailyJokePage', () => {
  loadedPages.add('DailyJokePage')
  return { DailyJokePage: () => <div data-testid="page-daily" /> }
})
vi.mock('@/pages/LoginPage', () => {
  loadedPages.add('LoginPage')
  return { LoginPage: () => <div data-testid="page-login" /> }
})
vi.mock('@/pages/RegisterPage', () => {
  loadedPages.add('RegisterPage')
  return { RegisterPage: () => <div data-testid="page-register" /> }
})
vi.mock('@/pages/GoogleCallbackPage', () => {
  loadedPages.add('GoogleCallbackPage')
  return { GoogleCallbackPage: () => <div data-testid="page-google-callback" /> }
})
vi.mock('@/pages/LibraryPage', () => {
  loadedPages.add('LibraryPage')
  return { LibraryPage: () => <div data-testid="page-library" /> }
})
vi.mock('@/pages/CollectionsPage', () => {
  loadedPages.add('CollectionsPage')
  return { CollectionsPage: () => <div data-testid="page-collections" /> }
})
vi.mock('@/pages/CollectionDetailPage', () => {
  loadedPages.add('CollectionDetailPage')
  return { CollectionDetailPage: () => <div data-testid="page-collection-detail" /> }
})
vi.mock('@/pages/TrendingPage', () => {
  loadedPages.add('TrendingPage')
  return { TrendingPage: () => <div data-testid="page-trending" /> }
})
vi.mock('@/pages/FavoritesPage', () => {
  loadedPages.add('FavoritesPage')
  return { FavoritesPage: () => <div data-testid="page-favorites" /> }
})
vi.mock('@/pages/ProfilePage', () => {
  loadedPages.add('ProfilePage')
  return { ProfilePage: () => <div data-testid="page-profile" /> }
})
vi.mock('@/pages/SettingsPage', () => {
  loadedPages.add('SettingsPage')
  return { SettingsPage: () => <div data-testid="page-settings" /> }
})
vi.mock('@/pages/BillingPage', () => {
  loadedPages.add('BillingPage')
  return { BillingPage: () => <div data-testid="page-billing" /> }
})
vi.mock('@/pages/NotFoundPage', () => {
  loadedPages.add('NotFoundPage')
  return { NotFoundPage: () => <div data-testid="page-not-found" /> }
})
vi.mock('@/pages/FlowPage', () => {
  loadedPages.add('FlowPage')
  return { FlowPage: () => <div data-testid="page-flow" /> }
})
vi.mock('@/pages/FlowCanvasPage', () => {
  loadedPages.add('FlowCanvasPage')
  return { FlowCanvasPage: () => <div data-testid="page-flow-canvas" /> }
})
vi.mock('@/pages/ExplorePage', () => {
  loadedPages.add('ExplorePage')
  return { ExplorePage: () => <div data-testid="page-explore" /> }
})
vi.mock('@/pages/CreatorHubPage', () => {
  loadedPages.add('CreatorHubPage')
  return { CreatorHubPage: () => <div data-testid="page-creator-hub" /> }
})
vi.mock('@/pages/CreatorInsightsPage', () => {
  loadedPages.add('CreatorInsightsPage')
  return { CreatorInsightsPage: () => <div data-testid="page-creator-insights" /> }
})
vi.mock('@/pages/CreatorContentPage', () => {
  loadedPages.add('CreatorContentPage')
  return { CreatorContentPage: () => <div data-testid="page-creator-content" /> }
})
vi.mock('@/pages/CreatorLibraryPage', () => {
  loadedPages.add('CreatorLibraryPage')
  return { CreatorLibraryPage: () => <div data-testid="page-creator-library" /> }
})
vi.mock('@/pages/CreatorCommunitiesPage', () => {
  loadedPages.add('CreatorCommunitiesPage')
  return { CreatorCommunitiesPage: () => <div data-testid="page-creator-communities" /> }
})
vi.mock('@/pages/CommunitiesPage', () => {
  loadedPages.add('CommunitiesPage')
  return { CommunitiesPage: () => <div data-testid="page-communities" /> }
})
vi.mock('@/pages/FormatPickerPage', () => {
  loadedPages.add('FormatPickerPage')
  return { FormatPickerPage: () => <div data-testid="page-format-picker" /> }
})
vi.mock('@/pages/EditorPage', () => {
  loadedPages.add('EditorPage')
  return { EditorPage: () => <div data-testid="page-editor" /> }
})
vi.mock('@/pages/SubmissionDetailPage', () => {
  loadedPages.add('SubmissionDetailPage')
  return { SubmissionDetailPage: () => <div data-testid="page-submission-detail" /> }
})
vi.mock('@/pages/JokeDetailPage', () => {
  loadedPages.add('JokeDetailPage')
  return { JokeDetailPage: () => <div data-testid="page-joke-detail" /> }
})
vi.mock('@/pages/ForgotPasswordPage', () => {
  loadedPages.add('ForgotPasswordPage')
  return { ForgotPasswordPage: () => <div data-testid="page-forgot-password" /> }
})
vi.mock('@/pages/PackDetailPage', () => {
  loadedPages.add('PackDetailPage')
  return { PackDetailPage: () => <div data-testid="page-pack-detail" /> }
})
vi.mock('@/pages/VerifyEmailPage', () => {
  loadedPages.add('VerifyEmailPage')
  return { VerifyEmailPage: () => <div data-testid="page-verify-email" /> }
})
vi.mock('@/pages/CreatorProfilePage', () => {
  loadedPages.add('CreatorProfilePage')
  return { CreatorProfilePage: () => <div data-testid="page-creator-profile" /> }
})
vi.mock('@/pages/HomePageLegacy', () => {
  loadedPages.add('HomePageLegacy')
  return { HomePageLegacy: () => <div data-testid="page-home-legacy" /> }
})
vi.mock('@/pages/TrendingPageLegacy', () => {
  loadedPages.add('TrendingPageLegacy')
  return { TrendingPageLegacy: () => <div data-testid="page-trending-legacy" /> }
})
vi.mock('@/pages/FavoritesPageLegacy', () => {
  loadedPages.add('FavoritesPageLegacy')
  return { FavoritesPageLegacy: () => <div data-testid="page-favorites-legacy" /> }
})
vi.mock('@/pages/DraftsPageLegacy', () => {
  loadedPages.add('DraftsPageLegacy')
  return { DraftsPageLegacy: () => <div data-testid="page-drafts-legacy" /> }
})
vi.mock('@/pages/ProfilePageLegacy', () => {
  loadedPages.add('ProfilePageLegacy')
  return { ProfilePageLegacy: () => <div data-testid="page-profile-legacy" /> }
})
vi.mock('@/pages/SettingsPageLegacy', () => {
  loadedPages.add('SettingsPageLegacy')
  return { SettingsPageLegacy: () => <div data-testid="page-settings-legacy" /> }
})
vi.mock('@/pages/SubmitJokePageLegacy', () => {
  loadedPages.add('SubmitJokePageLegacy')
  return { SubmitJokePageLegacy: () => <div data-testid="page-submit-legacy" /> }
})

// ── ProtectedRoute → passthrough (no auth check in route tests) ───────────────
vi.mock('@/app/providers/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

// ── GuestOnlyRoute → passthrough ─────────────────────────────────────────────
vi.mock('@/app/providers/GuestOnlyRoute', () => ({
  GuestOnlyRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

// ── Legacy Layout → passthrough ───────────────────────────────────────────────
vi.mock('@/components/Layout', () => ({
  Layout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

// This file covers the reader-collections routes with the flag ON (the table
// the flag restores); routeRedirects.test.tsx covers the shipped flag-off
// redirects to /library (D-05).
vi.mock('@/lib/features', () => ({ FEATURES: { readerCollections: true } }))

import { routes } from './routeConfig'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(<RouterProvider router={router} />)
}

describe('redirect routes', () => {
  it('/submit redirects to /create/new', async () => {
    renderAt('/submit')
    // After redirect, FormatPickerPage should render
    expect(await screen.findByTestId('page-format-picker')).toBeInTheDocument()
  })

  it('/drafts redirects to /create', async () => {
    renderAt('/drafts')
    // After redirect, CreatorHubPage should render
    expect(await screen.findByTestId('page-creator-hub')).toBeInTheDocument()
  })
})

describe('create routes', () => {
  it('/create renders CreatorHubPage', async () => {
    renderAt('/create')
    expect(await screen.findByTestId('page-creator-hub')).toBeInTheDocument()
  })

  it('/create/insights renders CreatorInsightsPage', async () => {
    renderAt('/create/insights')
    expect(await screen.findByTestId('page-creator-insights')).toBeInTheDocument()
  })

  it('/create/content renders CreatorContentPage before the draft wildcard', async () => {
    renderAt('/create/content')
    expect(await screen.findByTestId('page-creator-content')).toBeInTheDocument()
  })

  it('/create/library renders CreatorLibraryPage before the draft wildcard', async () => {
    renderAt('/create/library')
    expect(await screen.findByTestId('page-creator-library')).toBeInTheDocument()
  })

  it('/create/communities renders CreatorCommunitiesPage before the draft wildcard', async () => {
    renderAt('/create/communities')
    expect(await screen.findByTestId('page-creator-communities')).toBeInTheDocument()
  })

  it('/communities and /communities/:slug render CommunitiesPage', async () => {
    renderAt('/communities/space')
    expect(await screen.findByTestId('page-communities')).toBeInTheDocument()
  })

  it('/create/new renders FormatPickerPage', async () => {
    renderAt('/create/new')
    expect(await screen.findByTestId('page-format-picker')).toBeInTheDocument()
  })

  it('/create/new/:formatSlug renders EditorPage (not captured as :draftId)', async () => {
    renderAt('/create/new/oneliner')
    expect(await screen.findByTestId('page-editor')).toBeInTheDocument()
  })

  it('/create/:draftId renders EditorPage', async () => {
    renderAt('/create/42')
    expect(await screen.findByTestId('page-editor')).toBeInTheDocument()
  })

  it('/create/:draftId/view renders SubmissionDetailPage', async () => {
    renderAt('/create/42/view')
    expect(await screen.findByTestId('page-submission-detail')).toBeInTheDocument()
  })
})

describe('collections routes (FEATURES.readerCollections on)', () => {
  it('/collections renders CollectionsPage', async () => {
    renderAt('/collections')
    expect(await screen.findByTestId('page-collections')).toBeInTheDocument()
  })

  it('/collections/:id renders CollectionDetailPage', async () => {
    renderAt('/collections/42')
    expect(await screen.findByTestId('page-collection-detail')).toBeInTheDocument()
  })
})

describe('code-split routes (PERF-001)', () => {
  // Runs against the module graph as it stands after importing routeConfig.
  // Earlier tests in this file may already have visited some lazy routes, so
  // only assert on pages no other test navigates to.
  it('keeps the entry pages eager and does not load lazy pages up front', () => {
    expect(loadedPages.has('LandingPage')).toBe(true)
    expect(loadedPages.has('ExplorePage')).toBe(true)
    expect(loadedPages.has('JokeDetailPage')).toBe(true)
    expect(loadedPages.has('NotFoundPage')).toBe(true)
    expect(loadedPages.has('BillingPage')).toBe(false)
    expect(loadedPages.has('RegisterPage')).toBe(false)
  })

  it('loads a lazy page only when its route is visited', async () => {
    expect(loadedPages.has('BillingPage')).toBe(false)
    renderAt('/settings/billing')
    expect(await screen.findByTestId('page-billing')).toBeInTheDocument()
    expect(loadedPages.has('BillingPage')).toBe(true)
  })

  it('eager entry routes render on the first paint (no lazy round-trip)', () => {
    renderAt('/jokes/11442')
    expect(screen.getByTestId('page-joke-detail')).toBeInTheDocument()
  })

  it('lazy guest-only and public routes still resolve', async () => {
    renderAt('/register')
    expect(await screen.findByTestId('page-register')).toBeInTheDocument()
    renderAt('/privacy')
    expect(await screen.findByTestId('page-privacy')).toBeInTheDocument()
  })

  it('unknown paths render the eager 404 page', () => {
    renderAt('/definitely-not-a-route')
    expect(screen.getByTestId('page-not-found')).toBeInTheDocument()
  })
})
