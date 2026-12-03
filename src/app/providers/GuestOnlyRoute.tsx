import type { ReactNode } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/features/auth'
import { safeReturnTo } from '@/lib/safeReturnTo'

interface GuestOnlyRouteProps {
  children: ReactNode
}

/**
 * Inverse of ProtectedRoute: only render for anonymous users.
 * Used on /login and /register so that an already-authenticated user
 * doesn't see a sign-in form. A signed-in user goes to `returnTo` only when
 * it is a safe local path (safeReturnTo, decision D-06), else to the home
 * feed.
 */
export function GuestOnlyRoute({ children }: GuestOnlyRouteProps) {
  const { isAuthenticated, isLoading } = useAuth()
  const [searchParams] = useSearchParams()
  const { pathname } = useLocation()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F6F6]">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    )
  }

  if (isAuthenticated) {
    // On /verify-email the session appears the moment the code is accepted,
    // while VerifyEmailPage is still finishing up before it sends the new
    // account to onboarding (/flow). Both redirects must agree, or whichever
    // landed last decided — about 1 run in 3 left the student on /flow-canvas.
    const fallback = pathname === '/verify-email' ? '/flow' : '/flow-canvas'
    const returnTo = safeReturnTo(searchParams.get('returnTo')) ?? fallback
    return <Navigate to={returnTo} replace />
  }

  return <>{children}</>
}
