import { useId, useState } from 'react'
import { usePublicIdentity, useUpdateIdentity } from '@/features/profile'

/** Pull a human-readable message out of a DRF 400 ({handle: ['...']}) or fall back. */
function extractError(error: unknown): string {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data
  if (data) {
    const fieldErr = data.handle ?? data.display_name ?? data.detail
    if (Array.isArray(fieldErr) && fieldErr.length) return String(fieldErr[0])
    if (typeof fieldErr === 'string') return fieldErr
  }
  return 'Could not save. Please try again.'
}

/** Which field a DRF 400 is about, so the error can be tied to that input. */
function errorField(error: unknown): 'handle' | 'display_name' | null {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data
  if (data?.handle) return 'handle'
  if (data?.display_name) return 'display_name'
  return null
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  height: 40,
  padding: '0 12px',
  borderRadius: 10,
  border: '1px solid #E4E4E7',
  background: '#fff',
  fontSize: 14,
  color: '#1A1A1A',
}

const labelStyle: React.CSSProperties = { display: 'block', marginBottom: 6 }

/**
 * Edit the user's public display name + @handle. Real path: PATCH /users/me/profile/
 * (validated server-side: 3–30 chars, lowercase alphanumeric/underscore, unique).
 */
export function PublicIdentityEditor() {
  const { data: identity, isLoading } = usePublicIdentity()
  const update = useUpdateIdentity()
  const errorId = `${useId()}-identity-error`
  // 3.3: the error is linked to the field it is about (aria-invalid +
  // aria-describedby), not only shown below the form.
  // A name of only spaces is refused here with the server's own wording: it
  // used to be trimmed to '' and saved, showing 'Saved.' (QA-018).
  const [localError, setLocalError] = useState<string | null>(null)
  const badField = localError ? 'display_name' : update.isError ? errorField(update.error) : null
  const fieldErrorProps = (field: 'handle' | 'display_name') =>
    badField === field ? { 'aria-invalid': true as const, 'aria-describedby': errorId } : {}

  // Local edits only; until the user types, the inputs show the server values
  // directly (no effect-driven seeding). Cleared once a save succeeds, so the
  // inputs fall back to the freshly cached identity.
  const [draft, setDraft] = useState<{ displayName: string; handle: string } | null>(null)
  const displayName = draft?.displayName ?? identity?.display_name ?? ''
  const handle = draft?.handle ?? identity?.handle ?? ''
  const dirty = draft !== null

  const onSave = () => {
    if (displayName.length > 0 && displayName.trim() === '') {
      setLocalError("Display name can't be blank.")
      return
    }
    setLocalError(null)
    update.mutate(
      { display_name: displayName.trim(), handle: handle.trim() },
      { onSuccess: () => setDraft(null) },
    )
  }

  const cleanHandle = handle.trim().replace(/^@/, '').toLowerCase()
  const previewHandle = cleanHandle ? `@${cleanHandle}` : identity?.username || '@you'

  if (isLoading) {
    return <div style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>Loading your public identity…</div>
  }

  return (
    <div>
      <div style={{ fontSize: 14, color: 'var(--color-text-secondary)', marginBottom: 12 }}>
        How you appear on your creator profile and follower lists. Your email is never shown publicly.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
        <label style={labelStyle}>
          <span className="eyebrow-mono">Display name</span>
          <input
            data-testid="identity-display-name"
            style={inputStyle}
            value={displayName}
            placeholder="e.g. Pun Queen"
            maxLength={50}
            {...fieldErrorProps('display_name')}
            onChange={(e) => {
              setLocalError(null)
              setDraft({ displayName: e.target.value, handle })
            }}
          />
        </label>
        <label style={labelStyle}>
          <span className="eyebrow-mono">Handle</span>
          <input
            data-testid="identity-handle"
            style={inputStyle}
            value={handle}
            placeholder="e.g. punqueen"
            maxLength={30}
            {...fieldErrorProps('handle')}
            onChange={(e) => setDraft({ displayName, handle: e.target.value })}
          />
        </label>
      </div>

      <div style={{ marginTop: 8, fontSize: 14, color: 'var(--color-text-secondary)' }}>
        Preview: <strong data-testid="identity-preview">{previewHandle}</strong>
        <span style={{ marginLeft: 6 }}>· lowercase letters, numbers, underscore (3–30 chars)</span>
      </div>

      {(localError || update.isError) && (
        <div id={errorId} data-testid="identity-error" role="alert" style={{ marginTop: 10, fontSize: 14, color: 'var(--color-danger)' }}>
          {localError ?? extractError(update.error)}
        </div>
      )}
      {update.isSuccess && !dirty && !localError && (
        <div data-testid="identity-success" style={{ marginTop: 10, fontSize: 14, color: '#15803D' }}>
          Saved.
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        <button
          type="button"
          data-testid="identity-save"
          className="btn-flow-primary"
          style={{ height: 40, fontSize: 13, opacity: update.isPending ? 0.6 : 1 }}
          disabled={update.isPending}
          onClick={onSave}
        >
          {update.isPending ? 'Saving…' : 'Save identity'}
        </button>
      </div>
    </div>
  )
}
