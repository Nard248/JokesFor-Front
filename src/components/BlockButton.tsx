import { useContext, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Modal } from '@/components/ui/modal'
import { ToastContext } from '@/components/ui/toast'
import { useMyBlocks, useBlockUser, useUnblockUser } from '@/features/moderation'
import { useAuthStore } from '@/features/auth/store'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import type { BlockedUser } from '@/lib/api'

/** "@handle" for the confirmation copy; handles may arrive with or without the "@". */
function displayHandle(user: BlockedUser): string {
  const handle = user.username?.trim()
  if (handle) return handle.startsWith('@') ? handle : `@${handle}`
  return user.name || 'this user'
}

/**
 * Block/unblock toggle for a user. Auth-gated; reflects current block state.
 * Blocking is confirmed in a dialog naming the user first — nothing is POSTed
 * until the user confirms (SWARM-018). Unblocking is not destructive and
 * stays one tap.
 */
export function BlockButton({ user, onBlocked }: { user: BlockedUser; onBlocked?: () => void }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const navigate = useNavigate()
  const { isMobile } = useBreakpoint()
  const { data: blocks } = useMyBlocks()
  const block = useBlockUser()
  const unblock = useUnblockUser()
  const toastCtx = useContext(ToastContext)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const isBlocked = !!blocks?.some((b) => b.id === user.id)
  const pending = block.isPending || unblock.isPending
  const handle = displayHandle(user)

  const onClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!isAuthenticated) {
      navigate('/login')
      return
    }
    if (isBlocked) {
      unblock.mutate(user.id)
    } else {
      // WebKit does not focus a button on click; focus it so the Modal can
      // return focus here on Cancel.
      e.currentTarget.focus()
      block.reset()
      setConfirmOpen(true)
    }
  }

  const onConfirm = () => {
    block.mutate(user, {
      onSuccess: () => {
        setConfirmOpen(false)
        // Say it happened (3.4): the profile page redirects away on block.
        toastCtx?.toast({
          message: `You blocked ${handle}. Unblock any time in Settings → Blocked users.`,
          variant: 'success',
        })
        onBlocked?.()
      },
    })
  }

  return (
    <>
      <Button
        variant="ghost"
        onClick={onClick}
        disabled={pending}
        data-testid="block-button"
        style={{ minHeight: isMobile ? 44 : undefined }}
      >
        {isBlocked ? 'Unblock' : 'Block'}
      </Button>
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Block ${handle}?`}
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} data-testid="block-cancel">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={onConfirm}
              disabled={block.isPending}
              data-testid="block-confirm"
            >
              {block.isPending ? 'Blocking…' : `Block ${handle}`}
            </Button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
          You won&apos;t see each other&apos;s jokes. You can unblock them anytime in Settings → Blocked users.
        </p>
        {block.isError && (
          <div role="alert" className="text-sm text-red-700" style={{ marginTop: 12 }}>
            Could not block {handle}. Please try again.
          </div>
        )}
      </Modal>
    </>
  )
}
