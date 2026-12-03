// Google OAuth helper — builds the consent screen URL.
//
// REDIRECT URI RESOLUTION (in priority order):
//   1. VITE_GOOGLE_OAUTH_REDIRECT_URI env var if set (used in CI/prod deploys
//      to lock the URI to web.app, since the backend's GOOGLE_OAUTH_CALLBACK_URL
//      is currently fixed to that one origin).
//   2. window.location.origin + '/auth/google/callback' — dynamic. Used in
//      local dev. If the backend's hardcoded callback URL doesn't match,
//      Google will reject with `redirect_uri_mismatch` AND the user stays on
//      localhost (they see an error instead of being bounced to prod).
//
// Per the backend handout §5.3, the OAuth client config in GCP already has
// localhost variants registered, so Google itself accepts localhost as a
// valid redirect_uri.

const GOOGLE_OAUTH_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth'
const SCOPES = ['openid', 'email', 'profile']
const RETURN_TO_KEY = 'auth.returnTo'
const SIGNUP_DOB_KEY = 'auth.signupDob'

/** Shown when this build cannot start Google sign-in. */
export const GOOGLE_UNAVAILABLE_MSG =
  "Google sign-in isn't available right now. Use your email address instead."

/**
 * Compute the canonical redirect URI for OAuth.
 * - Env var override wins (used in prod to lock to web.app)
 * - Otherwise, current origin (works on localhost AND any deployed origin)
 */
export function getOAuthRedirectUri(): string {
  const fromEnv = import.meta.env.VITE_GOOGLE_OAUTH_REDIRECT_URI
  if (fromEnv) return fromEnv
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/auth/google/callback`
  }
  return 'https://jokesforfront.web.app/auth/google/callback'
}

// Back-compat export for places that still read this constant.
export const GOOGLE_OAUTH_REDIRECT_URI = getOAuthRedirectUri()

/**
 * Build the URL to redirect the user to Google's consent screen.
 * Optionally stash a `returnTo` path in sessionStorage to navigate to
 * after a successful exchange.
 */
export function getGoogleAuthUrl(returnTo?: string): string {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  if (!clientId) {
    // A build without VITE_GOOGLE_CLIENT_ID (set it in .env locally and in the
    // deploy workflow). Callers show this message, so it is user-facing copy,
    // never the developer note (3.4 human-readable errors, 3.7 no debug text).
    throw new Error(GOOGLE_UNAVAILABLE_MSG)
  }

  if (returnTo) {
    sessionStorage.setItem(RETURN_TO_KEY, returnTo)
  }

  const params = new URLSearchParams({
    client_id: clientId,
    // Resolve dynamically every time so we follow the current origin.
    redirect_uri: getOAuthRedirectUri(),
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
  })

  return `${GOOGLE_OAUTH_AUTHORIZE}?${params.toString()}`
}

/** Read and clear the stashed returnTo from sessionStorage. */
export function consumeReturnTo(): string {
  const value = sessionStorage.getItem(RETURN_TO_KEY)
  sessionStorage.removeItem(RETURN_TO_KEY)
  return value || '/'
}

// ── Signup DOB stash (COPPA age gate) ───────────────────────────────────────
// Google authorization codes are single-use, so we CANNOT do a dob_required
// round-trip and reuse the code. Instead the signup path validates DOB (>=13)
// up front, stashes it here, and the callback reads it to send date_of_birth on
// the single code-exchange POST. sessionStorage survives the Google redirect
// (same origin, same tab), just like returnTo above.

/** Stash the signup DOB (ISO YYYY-MM-DD) before redirecting to Google. */
export function stashSignupDob(dob: string): void {
  sessionStorage.setItem(SIGNUP_DOB_KEY, dob)
}

/** Read and clear the stashed signup DOB. Returns null if none (login path). */
export function consumeSignupDob(): string | null {
  const value = sessionStorage.getItem(SIGNUP_DOB_KEY)
  sessionStorage.removeItem(SIGNUP_DOB_KEY)
  return value || null
}

/** Clear any stashed signup DOB (e.g. on the login path or after an error). */
export function clearSignupDob(): void {
  sessionStorage.removeItem(SIGNUP_DOB_KEY)
}
