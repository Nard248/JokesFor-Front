import { Link, useLocation } from 'react-router'
import { Modal } from '@/components/ui/modal'

export type SignUpPromptAction = 'save' | 'react'

const COPY: Record<SignUpPromptAction, { title: string; body: string }> = {
  save: {
    title: 'Sign up to save jokes',
    body: 'Create a free account to keep the jokes you like in your library and find them again on any device.',
  },
  react: {
    title: 'Sign up to react',
    body: 'Create a free account to react to jokes and help the best ones rise to the top.',
  },
}

interface SignUpPromptProps {
  /** What the signed-out reader just tried to do; picks the copy. */
  action: SignUpPromptAction
  onClose: () => void
}

/**
 * Shown when a signed-out reader taps an engagement control (react, save).
 * Mount it only while it is open: it reads the router location to send the
 * reader back to this page after signing up or in.
 */
export function SignUpPrompt({ action, onClose }: SignUpPromptProps) {
  const location = useLocation()
  const returnTo = encodeURIComponent(`${location.pathname}${location.search}`)
  const copy = COPY[action]

  return (
    // The dialog is portalled, but React still bubbles its clicks through the
    // component tree. Cards sit inside a detail <Link>: stop those clicks here
    // so a tap anywhere in the dialog never opens the joke behind it.
    <div style={{ display: 'contents' }} onClick={(e) => e.stopPropagation()}>
      <Modal open onClose={onClose} title={copy.title}>
        <p style={{ fontSize: 16, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>{copy.body}</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 20 }}>
          <Link
            to={`/register?returnTo=${returnTo}`}
            className="btn-flow-primary"
            style={{ justifyContent: 'center', textDecoration: 'none' }}
          >
            Create free account
          </Link>
          <Link
            to={`/login?returnTo=${returnTo}`}
            className="btn-flow-ghost"
            style={{ justifyContent: 'center', height: 48, fontSize: 15, textDecoration: 'none' }}
          >
            Sign in
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="btn-flow-ghost"
            style={{ justifyContent: 'center', height: 44, border: 'none', color: 'var(--color-text-secondary)' }}
          >
            Not now
          </button>
        </div>
      </Modal>
    </div>
  )
}
