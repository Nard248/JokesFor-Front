import { useEffect, useRef, useState } from 'react'
import { Modal } from '@/components/ui/modal'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useCreateAppeal, useMyAppeals } from '@/features/appeals'

interface AppealButtonProps {
  /** Set for a takedown appeal (removed joke). Exactly one of jokeId/submissionId is passed. */
  jokeId?: number
  /** Set for a rejection appeal (rejected submission). */
  submissionId?: number
  label?: string
  /** Smaller footprint for inline placement (e.g. inside a notification row). */
  compact?: boolean
}

/** Pull a human-readable message out of the appeal-create 400s (DRF
 * `{non_field_errors: [...]}` from serializer.validate(), or `{detail}` from a
 * NotFound) or fall back to a generic message. */
function extractAppealError(error: unknown): string {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data
  if (data) {
    const nfe = data.non_field_errors
    if (Array.isArray(nfe) && nfe.length) return String(nfe[0])
    if (typeof data.detail === 'string') return data.detail
  }
  return 'Could not submit your appeal. Please try again.'
}

/**
 * Appeal CTA + modal — opens a small "reason" form and POSTs it via
 * useCreateAppeal(). Used on the rejected SubmissionDetailPage state and on
 * removal/rejection inbox notifications. When the caller already has a
 * pending appeal for the same target (from /users/me/appeals/) it renders a
 * disabled "Appeal pending" instead (UXC-011); a duplicate-open-appeal 400
 * from the backend is still surfaced as the error message.
 */
export function AppealButton({ jokeId, submissionId, label = 'Appeal this decision', compact }: AppealButtonProps) {
  const createAppeal = useCreateAppeal()
  const { data: myAppeals } = useMyAppeals()
  const hasPendingAppeal = !!myAppeals?.some(
    (a) =>
      a.status === 'pending' &&
      ((jokeId !== undefined && a.target_type === 'joke' && a.target_id === jokeId) ||
        (submissionId !== undefined && a.target_type === 'submission' && a.target_id === submissionId)),
  )
  const [open, setOpen] = useState(false)
  const [reasonText, setReasonText] = useState('')
  const [done, setDone] = useState(false)
  const doneRef = useRef<HTMLSpanElement>(null)

  // The trigger is replaced by the confirmation on success, so the Modal's
  // focus-return target is gone: move focus to the confirmation instead of
  // letting it drop to <body> (A11Y-012).
  useEffect(() => {
    if (done) doneRef.current?.focus()
  }, [done])

  const onOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
    // WebKit does not focus a button on click; focus it so the Modal can
    // return focus here on close (A11Y-012).
    e.currentTarget.focus()
    createAppeal.reset()
    setOpen(true)
  }

  const onSubmit = () => {
    if (!reasonText.trim()) return
    createAppeal.mutate(
      { joke_id: jokeId, submission_id: submissionId, reason_text: reasonText.trim() },
      { onSuccess: () => { setDone(true); setOpen(false) } },
    )
  }

  // The live region is always mounted so the confirmation is announced when
  // its text appears (a region inserted together with its text often is not).
  const status = (
    // The type size and line-height sit on the region itself: set only on the
    // inner span, the 16px/24px strut of this inline parent spaced wrapped
    // lines 2x apart on phones (3.1 line-height 1.4–1.6).
    <span role="status" style={{ fontSize: compact ? 12 : 13, lineHeight: 1.5 }}>
      {done && (
        <span
          ref={doneRef}
          tabIndex={-1}
          data-testid="appeal-submitted"
          style={{ color: '#15803D', fontWeight: 600 }}
        >
          Appeal submitted — we&apos;ll notify you once it&apos;s reviewed.
        </span>
      )}
    </span>
  )

  return (
    <>
      {status}
      {!done && hasPendingAppeal && (
        <button
          type="button"
          data-testid="appeal-pending"
          disabled
          style={{
            background: 'none',
            border: 0,
            cursor: 'default',
            padding: 0,
            // 44px touch target (3.2), also in the dense notifications panel.
            minHeight: 44,
            display: 'inline-flex',
            alignItems: 'center',
            color: 'var(--color-text-muted)',
            fontWeight: 700,
            fontSize: compact ? 12 : 14,
          }}
        >
          Appeal pending
        </button>
      )}
      {!done && !hasPendingAppeal && (
        <button
          type="button"
          data-testid="appeal-button"
          onClick={onOpen}
          style={{
            background: 'none',
            border: 0,
            cursor: 'pointer',
            padding: 0,
            minHeight: 44,
            display: 'inline-flex',
            alignItems: 'center',
            color: '#6A1CF6',
            fontWeight: 700,
            fontSize: compact ? 12 : 14,
            textDecoration: 'none',
          }}
        >
          {label}
        </button>
      )}
      <Modal
        open={open && !done}
        onClose={() => setOpen(false)}
        title="Appeal this decision"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button
              onClick={onSubmit}
              disabled={!reasonText.trim() || createAppeal.isPending}
              data-testid="appeal-submit"
            >
              {createAppeal.isPending ? 'Submitting…' : 'Submit appeal'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <p style={{ margin: '0 0 8px', fontSize: 13, color: '#6B7280' }}>
            Tell us why you think this decision should be reversed. Our team reviews every appeal.
          </p>
          <Textarea
            aria-label="Reason for appeal"
            placeholder="Explain why this joke/submission shouldn't have been removed or rejected…"
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            maxLength={1000}
            data-testid="appeal-reason"
          />
          {createAppeal.isError && (
            <div role="alert" data-testid="appeal-error" className="text-sm text-red-700">
              {extractAppealError(createAppeal.error)}
            </div>
          )}
        </div>
      </Modal>
    </>
  )
}
