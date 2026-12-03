import type { ReactNode } from 'react'
import { Navigate, useSearchParams } from 'react-router'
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

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F6F6]">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    )
  }

  if (isAuthenticated) {
    const returnTo = safeReturnTo(searchParams.get('returnTo')) ?? '/flow-canvas'
    return <Navigate to={returnTo} replace />
  }

  return <>{children}</>
}
