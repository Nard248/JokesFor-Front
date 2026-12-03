/**
 * LegalPages.test.tsx
 *
 * Verifies that each legal route renders its document title and the
 * published version line (v1.0, no DRAFT banner: D-17), and that /cookies
 * redirects to /cookie-policy.
 *
 * Strategy: import the real `routes` array (which includes the legal pages)
 * and mock @/pages for the NON-legal pages so we avoid pulling in their
 * heavy dependency trees. The legal pages are imported directly from their
 * source files so they're real (not mocked).
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

// Mock all non-legal pages so their deps (auth store, TanStack Query, etc.)
// don't run in this test suite.
vi.mock('@/pages', async (importActual) => {
  const actual = await importActual<typeof import('@/pages')>()
  return {
    ...actual,
    // override only the non-legal heavy pages
    HomePage: () => <div data-testid="page-home" />,
    SearchPage: () => <div data-testid="page-search" />,
    DailyJokePage: () => <div data-testid="page-daily" />,
    LoginPage: () => <div data-testid="page-login" />,
    RegisterPage: () => <div data-testid="page-register" />,
    GoogleCallbackPage: () => <div data-testid="page-google-callback" />,
    LibraryPage: () => <div data-testid="page-library" />,
    TrendingPage: () => <div data-testid="page-trending" />,
    FavoritesPage: () => <div data-testid="page-favorites" />,
    ProfilePage: () => <div data-testid="page-profile" />,
    SettingsPage: () => <div data-testid="page-settings" />,
    NotFoundPage: () => <div data-testid="page-not-found" />,
    FlowPage: () => <div data-testid="page-flow" />,
    FlowCanvasPage: () => <div data-testid="page-flow-canvas" />,
    ExplorePage: () => <div data-testid="page-explore" />,
    CreatorHubPage: () => <div data-testid="page-creator-hub" />,
    FormatPickerPage: () => <div data-testid="page-format-picker" />,
    EditorPage: () => <div data-testid="page-editor" />,
    SubmissionDetailPage: () => <div data-testid="page-submission-detail" />,
    JokeDetailPage: () => <div data-testid="page-joke-detail" />,
    ForgotPasswordPage: () => <div data-testid="page-forgot-password" />,
    PackDetailPage: () => <div data-testid="page-pack-detail" />,
    VerifyEmailPage: () => <div data-testid="page-verify-email" />,
    HomePageLegacy: () => <div data-testid="page-home-legacy" />,
    TrendingPageLegacy: () => <div data-testid="page-trending-legacy" />,
    FavoritesPageLegacy: () => <div data-testid="page-favorites-legacy" />,
    DraftsPageLegacy: () => <div data-testid="page-drafts-legacy" />,
    ProfilePageLegacy: () => <div data-testid="page-profile-legacy" />,
    SettingsPageLegacy: () => <div data-testid="page-settings-legacy" />,
    SubmitJokePageLegacy: () => <div data-testid="page-submit-legacy" />,
    OnboardingPage: () => <div data-testid="page-onboarding" />,
    DraftsPage: () => <div data-testid="page-drafts" />,
    SubmitJokePage: () => <div data-testid="page-submit" />,
  }
})

vi.mock('@/app/providers/ProtectedRoute', () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/app/providers/GuestOnlyRoute', () => ({
  GuestOnlyRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))
vi.mock('@/components/Layout', () => ({
  Layout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

// Firebase mock so App-level providers don't error
vi.mock('@/lib/firebase', () => ({
  initAnalytics: vi.fn(async () => null),
  isAnalyticsInitialized: vi.fn(() => false),
}))

import { routes } from '@/app/routeConfig'

const VERSION_LINE = 'Version 1.0 · Effective 3 December 2026'

/** The page shows the published version line and no DRAFT banner. */
function expectPublishedVersion() {
  expect(screen.getByText(VERSION_LINE)).toBeInTheDocument()
  expect(screen.queryByText(/DRAFT/)).toBeNull()
  expect(screen.queryByRole('note', { name: /draft/i })).toBeNull()
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <HelmetProvider>
      <RouterProvider router={router} />
    </HelmetProvider>,
  )
}

describe('Legal pages render correct title and the v1.0 version line', () => {
  it('/privacy renders Privacy Policy with the version line, no DRAFT banner', async () => {
    renderAt('/privacy')
    expect(await screen.findByText('Privacy Policy')).toBeInTheDocument()
    expectPublishedVersion()
  })

  it('/terms renders Terms of Service with the version line, no DRAFT banner', async () => {
    renderAt('/terms')
    expect(await screen.findByText('Terms of Service')).toBeInTheDocument()
    expectPublishedVersion()
  })

  it('/cookie-policy renders Cookie Policy with the version line, no DRAFT banner', async () => {
    renderAt('/cookie-policy')
    expect(await screen.findByText('Cookie Policy')).toBeInTheDocument()
    expectPublishedVersion()
  })

  it("/childrens-privacy renders Children's Privacy Policy with the version line, no DRAFT banner", async () => {
    renderAt('/childrens-privacy')
    expect(await screen.findByText("Children's Privacy Policy")).toBeInTheDocument()
    expectPublishedVersion()
  })
})

describe('/cookies redirect', () => {
  it('/cookies redirects to /cookie-policy and renders the cookie doc', async () => {
    renderAt('/cookies')
    // After redirect, cookie-policy content should be visible
    expect(await screen.findByText('Cookie Policy')).toBeInTheDocument()
    expectPublishedVersion()
  })
})

describe('Cookie policy is factually accurate about session storage (COPY-014 / SWARM-015)', () => {
  it('describes the session as HttpOnly cookies, not a localStorage token', async () => {
    renderAt('/cookie-policy')
    await screen.findByText('Cookie Policy')
    const text = document.body.textContent ?? ''
    expect(text).toMatch(/HttpOnly cookies/)
    expect(text).not.toMatch(/localStorage to store your session/i)
    // localStorage is still named, but only for the consent choice.
    const localStorageSentences = text.split(/(?<=\.)\s*/).filter((t) => /localStorage/.test(t))
    expect(localStorageSentences.length).toBeGreaterThan(0)
    localStorageSentences.forEach((t) => expect(t).not.toMatch(/session|token/i))
  })
})

describe('Legal page contrast (A11Y-011)', () => {
  it('"Last updated" uses the secondary-text token (contrast >= 4.5:1, A11Y-011)', async () => {
    renderAt('/cookie-policy')
    const updated = await screen.findByText(/Last updated:/)
    expect(updated.getAttribute('style')).toContain('color: var(--color-text-secondary)')
  })
})

describe("Children's privacy uses US spelling (COPY-022)", () => {
  it('says "initialized", not "initialised"', async () => {
    renderAt('/childrens-privacy')
    await screen.findByText("Children's Privacy Policy")
    const text = document.body.textContent ?? ''
    expect(text).toMatch(/initialized/)
    expect(text).not.toMatch(/initialised/)
  })
})

describe('Version line contrast (legal-draft-banner-brand)', () => {
  it('is a plain muted line on the secondary-text token, not warning styling', async () => {
    renderAt('/privacy')
    const line = await screen.findByText(VERSION_LINE)
    expect(line.tagName).toBe('P')
    expect(line.getAttribute('style')).toContain('color: var(--color-text-secondary)')
    expect(line.getAttribute('style')).not.toMatch(/background/)
  })
})
