/**
 * The message to show when a media upload fails (SWARM-027).
 *
 * The upload endpoint explains a rejection in one of these shapes:
 *   {"detail": "msg"}                 throttling, auth
 *   {"file": "msg"}                   media validation (MediaValidationError)
 *   {"file": ["msg"]} / {"kind": [..]} the view's own DRF-style guards
 * The first readable string wins. Anything else — a network error (no
 * response), an HTML error page from a proxy — falls back to the editor's
 * generic message.
 */
export function uploadErrorMessage(error: unknown, fallback: string): string {
  const data = (error as { response?: { data?: unknown } } | null | undefined)?.response?.data
  if (!data || typeof data !== 'object') return fallback

  const record = data as Record<string, unknown>
  for (const key of ['detail', 'file', 'kind', 'non_field_errors']) {
    const message = firstString(record[key])
    if (message) return message
  }
  return fallback
}

function firstString(value: unknown): string | null {
  const candidate = Array.isArray(value) ? value[0] : value
  if (typeof candidate !== 'string') return null
  const trimmed = candidate.trim()
  // A server reason is one short sentence; anything long is not a message.
  return trimmed && trimmed.length <= 300 ? trimmed : null
}
