/**
 * The name we show a signed-in user for *themselves* (greeting, account menu,
 * avatar initial).
 *
 * Precedence: the public display name they chose (GET /users/me/profile/
 * `display_name`) → their account first name → `fallback`.
 *
 * It never uses `username` or `email`: registration sets `username` to the full
 * email address, so falling back to it greeted new students by their email.
 * Any candidate containing "@" is ignored for the same reason.
 */
export interface NameUser {
  first_name?: string | null
}

export interface NameIdentity {
  display_name?: string | null
  handle?: string | null
}

function usable(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim()
  return trimmed && !trimmed.includes('@') ? trimmed : ''
}

export function displayNameOf(
  user: NameUser | null | undefined,
  identity: NameIdentity | null | undefined,
  fallback = 'there',
): string {
  return usable(identity?.display_name) || usable(user?.first_name) || fallback
}

/** The user's chosen public handle as "@handle", or '' when none is set. */
export function handleOf(identity: NameIdentity | null | undefined): string {
  const raw = (identity?.handle ?? '').trim().replace(/^@/, '')
  return raw && !raw.includes('@') ? `@${raw}` : ''
}
