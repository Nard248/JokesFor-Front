import { useState, useEffect, type ReactNode } from 'react'
import type { SaveState } from '../autosave'

interface SaveIndicatorProps {
  saveState: SaveState
  lastSavedAt: number | null
  onRetry: () => void
  /**
   * Why the last save failed (useAutosave's lastError): 'offline', 'network'
   * or a short server message. Shown after "Save failed" so the creator knows
   * what to do.
   */
  errorReason?: string | null
}

// Text colours that meet 4.5:1 on white at 14px (UXC-009). Both are already
// used elsewhere in the app for success / error copy.
const SAVED_COLOR = '#15803D'
const ERROR_COLOR = '#A02B16'

function reasonText(reason: string | null | undefined): string | null {
  if (!reason) return null
  if (reason === 'offline') return "you're offline"
  if (reason === 'network') return "can't reach the server"
  return reason
}

/** Returns a short human-readable relative time string, e.g. "just now", "5s ago", "2m ago". */
function relativeTime(ts: number): string {
  const diff = Math.floor((Date.now() - ts) / 1000)
  if (diff < 10) return 'just now'
  if (diff < 60) return `${diff}s ago`
  return `${Math.floor(diff / 60)}m ago`
}

/** Displays autosave status inline. Renders inside an aria-live="polite" region. */
export function SaveIndicator({ saveState, lastSavedAt, onRetry, errorReason }: SaveIndicatorProps) {
  // Tick every 10s so the relative time label stays fresh
  const [, setTick] = useState(0)
  useEffect(() => {
    if (saveState !== 'saved' && !(saveState === 'idle' && lastSavedAt !== null)) return
    const id = setInterval(() => setTick((n) => n + 1), 10_000)
    return () => clearInterval(id)
  }, [saveState, lastSavedAt])

  let content: ReactNode = null

  if (saveState === 'debouncing') {
    content = <span style={{ opacity: 0.5 }}>…</span>
  } else if (saveState === 'saving') {
    content = <span style={{ opacity: 0.7 }}>Saving…</span>
  } else if (saveState === 'saved' || (saveState === 'idle' && lastSavedAt !== null)) {
    const relative = lastSavedAt ? relativeTime(lastSavedAt) : null
    content = (
      <span style={{ color: SAVED_COLOR }}>
        Saved{relative ? ` ${relative}` : ''}
      </span>
    )
  } else if (saveState === 'error') {
    const reason = reasonText(errorReason)
    content = (
      <>
        <span style={{ color: ERROR_COLOR }}>
          Save failed{reason ? ` — ${reason}` : ''}
        </span>
        {' · '}
        <button
          type="button"
          onClick={onRetry}
          style={{
            background: 'none',
            border: 'none',
            padding: '0 4px',
            minHeight: 24,
            cursor: 'pointer',
            color: '#6A1CF6',
            textDecoration: 'underline',
            font: 'inherit',
          }}
        >
          Retry
        </button>
      </>
    )
  }

  return (
    <span
      aria-live="polite"
      style={{
        fontSize: 14,
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
      }}
    >
      {content}
    </span>
  )
}
