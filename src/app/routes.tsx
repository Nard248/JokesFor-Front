import { createBrowserRouter, RouterProvider, useNavigation } from 'react-router'
import { ContentSelectionBoundary } from '@/features/discovery/ContentSelectionBoundary'
import { RouteErrorBoundary } from './RouteErrorBoundary'
import { ScrollToTop } from './ScrollToTop'
import { routes } from './routeConfig'

/**
 * Most pages are code-split (route `lazy`, PERF-001). While a page chunk is
 * downloading the router keeps the previous page on screen, so show a thin
 * progress bar at the top to acknowledge the tap on slow connections.
 */
function NavigationProgress() {
  const navigation = useNavigation()
  if (navigation.state !== 'loading') return null
  return (
    <div
      role="progressbar"
      aria-label="Loading page"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 3,
        background: 'var(--primary)',
        zIndex: 10000,
        pointerEvents: 'none',
      }}
    />
  )
}

function RootRoute() {
  return (
    <>
      <NavigationProgress />
      <ScrollToTop />
      <ContentSelectionBoundary />
    </>
  )
}

/** Shown only on a cold load straight onto a lazy route, until its chunk arrives. */
function InitialRouteFallback() {
  return (
    <div role="status" style={{ minHeight: '100vh', background: 'var(--color-flow-bg)' }}>
      <span className="sr-only">Loading…</span>
    </div>
  )
}

const router = createBrowserRouter([
  {
    element: <RootRoute />,
    errorElement: <RouteErrorBoundary />,
    hydrateFallbackElement: <InitialRouteFallback />,
    children: routes,
  },
])

export function AppRoutes() {
  return <RouterProvider router={router} />
}
