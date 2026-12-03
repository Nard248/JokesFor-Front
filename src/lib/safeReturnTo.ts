/**
 * Validate a post-auth `returnTo` before navigating to it (decision D-06,
 * OWASP "Unvalidated Redirects and Forwards"): only same-origin, app-local
 * paths are followed. Anything else returns `null` so the caller falls back
 * to its default landing route.
 *
 * Accepted: a path that starts with exactly one `/` (`/explore`,
 * `/jokes/11442?x=1#y`).
 *
 * Rejected:
 * - protocol-relative or backslash tricks (`//evil.com`, `/\evil.com`),
 *   including their percent-encoded forms (`/%2F/evil.com`, `/%5Cevil.com`);
 * - anything with a scheme (`https:`, `javascript:`) or not starting with `/`;
 * - backslashes and control characters anywhere;
 * - the auth screens themselves (`/login`, `/register`, `/verify-email`,
 *   `/auth/google/callback`), which would loop the user back into sign-in.
 *
 * The value is checked both as given and once-decoded, and the original
 * string is returned when it is safe.
 */

const LOOP_PATHS = ['/login', '/register', '/verify-email', '/auth/google/callback']

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/
const SCHEME = /^[a-z][a-z0-9+.-]*:/i

function isSafePath(value: string): boolean {
  if (!value.startsWith('/')) return false
  if (value.startsWith('//') || value.startsWith('/\\')) return false
  if (value.includes('\\')) return false
  if (CONTROL_CHARS.test(value)) return false
  if (SCHEME.test(value)) return false
  const pathname = value.split(/[?#]/, 1)[0].replace(/\/+$/, '').toLowerCase()
  if (LOOP_PATHS.includes(pathname)) return false
  return true
}

export function safeReturnTo(raw: string | null | undefined): string | null {
  if (!raw) return null
  if (!isSafePath(raw)) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    return null
  }
  if (!isSafePath(decoded)) return null
  return raw
}
