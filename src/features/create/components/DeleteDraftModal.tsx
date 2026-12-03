import { Modal } from '@/components/ui/modal'
import { Button } from '@/components/ui/button'

export interface DeleteDraftModalProps {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  /**
   * Names the draft being destroyed (UXC-012): a short excerpt of its text, or
   * "Untitled <format>" for a draft with no text yet.
   */
  draftLabel?: string
}

export function DeleteDraftModal({ open, onClose, onConfirm, draftLabel }: DeleteDraftModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Delete this draft?"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            Delete
          </Button>
        </>
      }
    >
      {draftLabel && (
        <p
          data-testid="delete-draft-label"
          style={{
            margin: '0 0 12px',
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--color-surface-light)',
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--color-flow-ink)',
            lineHeight: 1.5,
            overflowWrap: 'anywhere',
          }}
        >
          {draftLabel}
        </p>
      )}
      <p style={{ margin: 0, fontSize: 14, color: '#52525B', lineHeight: 1.6 }}>
        This draft will be permanently deleted and cannot be recovered. Are you sure?
      </p>
    </Modal>
  )
}
