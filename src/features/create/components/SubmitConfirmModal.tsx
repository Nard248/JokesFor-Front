import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'

export interface SubmitConfirmModalProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  /**
   * True while the latest edits are being saved and the submission is being
   * sent: the confirm button reads "Submitting…", both buttons are disabled
   * and Escape / backdrop clicks do not close the dialog (no double submit).
   */
  pending?: boolean
}

export function SubmitConfirmModal({ open, onClose, onConfirm, pending = false }: SubmitConfirmModalProps) {
  const close = pending ? () => {} : onClose
  return (
    <Modal
      open={open}
      onClose={close}
      title="Send to moderators?"
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="pill" onClick={onConfirm} disabled={pending} aria-busy={pending || undefined}>
            {pending ? 'Submitting…' : 'Submit'}
          </Button>
        </>
      }
    >
      <p style={{ margin: 0, fontSize: 14, color: '#52525B', lineHeight: 1.6 }}>
        Your joke will be reviewed by our moderation team before it goes live. This usually
        takes less than 24 hours. You won't be able to edit it while it's under review.
      </p>
    </Modal>
  )
}
