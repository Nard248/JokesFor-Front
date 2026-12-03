/**
 * Route table. Kept apart from routes.tsx (which only exports the
 * <AppRoutes/> component) so React Fast Refresh can hot-swap components.
 */
import { Navigate, Outlet } from 'react-router'
import type { ComponentType } from 'react'
import type { RouteObject } from 'react-router'
import { ProtectedRoute } from './providers/ProtectedRoute'
import { GuestOnlyRoute } from './providers/GuestOnlyRoute'
// Eager pages (PERF-001): the QR/share entry points and the 404 stay in the
// main chunk so a first visit renders without a second round-trip. Imported by
// file path, NOT through the `@/pages` barrel — a static import of the barrel
// would pull every page back into the main chunk.
import { LandingPage } from '@/pages/LandingPage'
import { ExplorePage } from '@/pages/ExplorePage'
import { JokeDetailPage } from '@/pages/JokeDetailPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { FEATURES } from '@/lib/features'

// Every other page is code-split with react-router's route `lazy`. The router
// keeps the current page on screen while the chunk loads, and a failed chunk
// fetch (stale build after a deploy) is handled by RouteErrorBoundary.
type Wrap = 'protected' | 'guest'

function page<M>(
  load: () => Promise<M>,
  pick: (mod: M) => ComponentType,
  wrap?: Wrap,
): () => Promise<Pick<RouteObject, 'element' | 'Component'>> {
  return async () => {
    const Page = pick(await load())
    if (wrap === 'protected') return { element: <ProtectedRoute><Page /></ProtectedRoute> }
    if (wrap === 'guest') return { element: <GuestOnlyRoute><Page /></GuestOnlyRoute> }
    return { Component: Page }
  }
}

// Reader Collections and Favorites (D-05): one verb "Save", one destination
// "Saved" (/library). While FEATURES.readerCollections is off, the old
// destinations redirect there instead of rendering empty dead ends.
const readerCollectionRoutes: RouteObject[] = FEATURES.readerCollections
  ? [
      { path: '/favorites', lazy: page(() => import('@/pages/FavoritesPage'), (m) => m.FavoritesPage, 'protected') },
      { path: '/collections', lazy: page(() => import('@/pages/CollectionsPage'), (m) => m.CollectionsPage, 'protected') },
      { path: '/collections/:id', lazy: page(() => import('@/pages/CollectionDetailPage'), (m) => m.CollectionDetailPage, 'protected') },
    ]
  : [
      { path: '/favorites', element: <Navigate to="/library" replace /> },
      { path: '/collections', element: <Navigate to="/library" replace /> },
      { path: '/collections/:id', element: <Navigate to="/library" replace /> },
    ]

export const routes: RouteObject[] = [
  // ─────────────────────────────────────────────────────────────────────
  // Canonical routes — all redesigned, all using FlowAppShell internally.
  // None of them get wrapped in the legacy `Layout` anymore.
  // ─────────────────────────────────────────────────────────────────────

  // Legal pages (public, no auth required)
  { path: '/privacy', lazy: page(() => import('@/pages/legal/PrivacyPage'), (m) => m.PrivacyPage) },
  { path: '/terms', lazy: page(() => import('@/pages/legal/TermsPage'), (m) => m.TermsPage) },
  { path: '/cookie-policy', lazy: page(() => import('@/pages/legal/CookiePolicyPage'), (m) => m.CookiePolicyPage) },
  { path: '/cookies', element: <Navigate to="/cookie-policy" replace /> },
  { path: '/childrens-privacy', lazy: page(() => import('@/pages/legal/ChildrenPrivacyPage'), (m) => m.ChildrenPrivacyPage) },

  // Public — anonymous marketing landing. Authenticated users hitting `/` are
  // redirected into the app (`/flow-canvas`) from inside LandingPage itself.
  { path: '/', element: <LandingPage /> },
  { path: '/search', lazy: page(() => import('@/pages/SearchPage'), (m) => m.SearchPage) },
  { path: '/daily', lazy: page(() => import('@/pages/DailyJokePage'), (m) => m.DailyJokePage) },
  { path: '/library', lazy: page(() => import('@/pages/LibraryPage'), (m) => m.LibraryPage) },
  { path: '/trending', lazy: page(() => import('@/pages/TrendingPage'), (m) => m.TrendingPage) },
  // Self-forming communities — public; personal affinity when signed in.
  { path: '/communities', lazy: page(() => import('@/pages/CommunitiesPage'), (m) => m.CommunitiesPage) },
  { path: '/communities/:slug', lazy: page(() => import('@/pages/CommunitiesPage'), (m) => m.CommunitiesPage) },

  // Help and the single support contact (D-19). Public: it is the App Store
  // Support URL.
  { path: '/support', lazy: page(() => import('@/pages/SupportPage'), (m) => m.SupportPage) },

  // Authenticated
  // Notices live in the header's notifications panel; this deep link (e-mailed
  // takedown notices, the support page) opens it on Today. Today rather than
  // "/": the landing page sends signed-in visitors to /flow-canvas and drops
  // the query string.
  { path: '/notifications', element: <ProtectedRoute><Navigate to="/flow-canvas?notifications=open" replace /></ProtectedRoute> },
  { path: '/profile', lazy: page(() => import('@/pages/ProfilePage'), (m) => m.ProfilePage, 'protected') },
  { path: '/settings', lazy: page(() => import('@/pages/SettingsPage'), (m) => m.SettingsPage, 'protected') },
  { path: '/settings/billing', lazy: page(() => import('@/pages/BillingPage'), (m) => m.BillingPage, 'protected') },

  // Favorites + Collections hub/detail, or redirects to Saved (flag above).
  ...readerCollectionRoutes,

  // Content creation — /create/* (specific paths before :draftId wildcard)
  { path: '/create', lazy: page(() => import('@/pages/CreatorHubPage'), (m) => m.CreatorHubPage, 'protected') },
  { path: '/create/insights', lazy: page(() => import('@/pages/CreatorInsightsPage'), (m) => m.CreatorInsightsPage, 'protected') },
  { path: '/create/content', lazy: page(() => import('@/pages/CreatorContentPage'), (m) => m.CreatorContentPage, 'protected') },
  { path: '/create/library', lazy: page(() => import('@/pages/CreatorLibraryPage'), (m) => m.CreatorLibraryPage, 'protected') },
  { path: '/create/communities', lazy: page(() => import('@/pages/CreatorCommunitiesPage'), (m) => m.CreatorCommunitiesPage, 'protected') },
  { path: '/create/new', lazy: page(() => import('@/pages/FormatPickerPage'), (m) => m.FormatPickerPage, 'protected') },
  { path: '/create/new/:formatSlug', lazy: page(() => import('@/pages/EditorPage'), (m) => m.EditorPage, 'protected') },
  { path: '/create/:draftId', lazy: page(() => import('@/pages/EditorPage'), (m) => m.EditorPage, 'protected') },
  { path: '/create/:draftId/view', lazy: page(() => import('@/pages/SubmissionDetailPage'), (m) => m.SubmissionDetailPage, 'protected') },

  // Legacy submit/drafts redirects → new create routes
  { path: '/submit', element: <Navigate to="/create/new" replace /> },
  { path: '/drafts', element: <Navigate to="/create" replace /> },

  // Redesigned flow
  { path: '/flow', lazy: page(() => import('@/pages/FlowPage'), (m) => m.FlowPage, 'protected') },
  { path: '/flow-canvas', lazy: page(() => import('@/pages/FlowCanvasPage'), (m) => m.FlowCanvasPage, 'protected') },
  { path: '/explore', element: <ExplorePage /> },

  // Auth
  { path: '/login', lazy: page(() => import('@/pages/LoginPage'), (m) => m.LoginPage, 'guest') },
  { path: '/register', lazy: page(() => import('@/pages/RegisterPage'), (m) => m.RegisterPage, 'guest') },
  { path: '/verify-email', lazy: page(() => import('@/pages/VerifyEmailPage'), (m) => m.VerifyEmailPage, 'guest') },
  { path: '/auth/google/callback', lazy: page(() => import('@/pages/GoogleCallbackPage'), (m) => m.GoogleCallbackPage) },
  // Forgot/reset password — single component, branches on URL.
  { path: '/forgot-password', lazy: page(() => import('@/pages/ForgotPasswordPage'), (m) => m.ForgotPasswordPage) },
  { path: '/reset-password', lazy: page(() => import('@/pages/ForgotPasswordPage'), (m) => m.ForgotPasswordPage) },

  // Public creator profiles (no auth required)
  { path: '/creators/:creatorId', lazy: page(() => import('@/pages/CreatorProfilePage'), (m) => m.CreatorProfilePage) },

  // Joke detail (logs JokeView server-side via ?source=)
  { path: '/jokes/:id', element: <JokeDetailPage /> },

  // Joke pack detail (editorial bundle)
  { path: '/packs/:slug', lazy: page(() => import('@/pages/PackDetailPage'), (m) => m.PackDetailPage) },

  // Backward compat aliases
  { path: '/onboarding', element: <Navigate to="/flow" replace /> },

  // ─────────────────────────────────────────────────────────────────────
  // /legacy/* — preserved old design versions for reference + reversion.
  // Wrapped in the legacy `Layout` because that's the chrome they were
  // designed for. Not linked from any nav; reachable by direct URL only.
  // Retire these once the redesigned versions are reviewed and approved.
  // ─────────────────────────────────────────────────────────────────────
  {
    path: '/legacy',
    // The legacy chrome is only needed by these reference routes — load it lazily too.
    lazy: async () => {
      const { Layout } = await import('@/components/Layout')
      return { element: <Layout><Outlet /></Layout> }
    },
    children: [
      { index: true, lazy: page(() => import('@/pages/HomePageLegacy'), (m) => m.HomePageLegacy) },
      { path: 'trending', lazy: page(() => import('@/pages/TrendingPageLegacy'), (m) => m.TrendingPageLegacy) },
      { path: 'favorites', lazy: page(() => import('@/pages/FavoritesPageLegacy'), (m) => m.FavoritesPageLegacy, 'protected') },
      { path: 'drafts', lazy: page(() => import('@/pages/DraftsPageLegacy'), (m) => m.DraftsPageLegacy, 'protected') },
      { path: 'profile', lazy: page(() => import('@/pages/ProfilePageLegacy'), (m) => m.ProfilePageLegacy, 'protected') },
      { path: 'settings', lazy: page(() => import('@/pages/SettingsPageLegacy'), (m) => m.SettingsPageLegacy, 'protected') },
    ],
  },
  // /legacy/submit — Submit had no Layout wrapper in legacy; keep that.
  { path: '/legacy/submit', lazy: page(() => import('@/pages/SubmitJokePageLegacy'), (m) => m.SubmitJokePageLegacy, 'protected') },

  // Catch-all
  { path: '*', element: <NotFoundPage /> },
]
