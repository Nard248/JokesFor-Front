import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'
import { Link } from 'react-router'
import { Bell, Check, Sparkles, UserPlus, ShieldAlert, Users } from 'lucide-react'
import { useNotifications, useMarkAllRead } from '@/features/notifications'
import { communityFormedCopy, communityFormedHref } from '@/features/notifications/copy'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { AppealButton } from '@/components/AppealButton'
import type { NotificationDTO } from '@/lib/api'

/** Appeal affordance for a notice: a direct takedown appeal (we know the joke
 * id) or a direct rejection appeal (backend now carries `data.submission_id`
 * on `joke_rejected` notices) open the modal inline. `review` is the
 * fallback for older `joke_rejected` notices filed before that field
 * existed — those link to the creator hub instead of guessing an id. */
type AppealAction =
  | { kind: 'joke'; jokeId: number }
  | { kind: 'submission'; submissionId: number }
  | { kind: 'review' }

type PanelItem = {
  icon: React.ReactNode
  title: string
  sub: string
  tone: 'purple' | 'lime' | 'amber'
  appeal?: AppealAction
  /** The joke the notice is about, quoted so the author can tell which one it was. */
  quote?: string
  /** In-app destination shown as a text link under the item (e.g. a community). */
  link?: { to: string; label: string }
}

/** slug/verb string -> "Title Case" for the reason shown in the removal notice. */
function prettify(value: string): string {
  return value
    .split(/[-_]/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
}

/** Text links inside a notice ("View submission", "Review & appeal"): small
 *  type, but a 44px-tall touch target (3.2). */
const PANEL_ACTION_STYLE: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: '#6A1CF6',
  textDecoration: 'none',
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
}

function formatDeadline(iso: string): string | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
}

function mapNotification(n: NotificationDTO): PanelItem {
  const data = n.data ?? {}
  switch (n.verb) {
    case 'followed_you':
      return { icon: <UserPlus size={15} />, title: `${n.actor?.name ?? 'Someone'} followed you`, sub: n.actor?.username ?? '', tone: 'purple' }
    case 'joke_published':
      return { icon: <Sparkles size={15} />, title: 'Your joke was published', sub: n.joke?.preview ?? '', tone: 'lime' }
    case 'joke_removed': {
      // Richer notice (statement of reasons): most-common report reason +
      // appeal deadline, when present. Graceful — older notifications carry
      // no `data`, so fall back to the original copy.
      const reason = typeof data.reason === 'string' ? data.reason : undefined
      const deadline = typeof data.appeal_deadline === 'string' ? formatDeadline(data.appeal_deadline) : null
      const sub = reason
        ? `Reason: ${prettify(reason)}.${deadline ? ` Appeal by ${deadline}.` : ''}`
        : n.joke?.preview ?? 'It broke our guidelines.'
      return {
        icon: <ShieldAlert size={15} />,
        title: 'A joke was removed',
        sub,
        tone: 'amber',
        // Name the joke (UXC-011). Without a reason the preview already is the sub.
        quote: reason ? n.joke?.preview || undefined : undefined,
        appeal: n.joke ? { kind: 'joke', jokeId: n.joke.id } : undefined,
      }
    }
    case 'joke_rejected': {
      const reason = typeof data.rejection_reason === 'string' ? data.rejection_reason : ''
      const submissionId = typeof data.submission_id === 'number' ? data.submission_id : undefined
      const preview = typeof data.preview === 'string' ? data.preview.trim() : ''
      return {
        icon: <ShieldAlert size={15} />,
        title: 'Your submission was rejected',
        sub: reason || 'It did not meet our guidelines.',
        tone: 'amber',
        // Name the entry (SWARM-019): newer notices carry its first words.
        quote: preview || undefined,
        appeal: submissionId !== undefined ? { kind: 'submission', submissionId } : { kind: 'review' },
        // Open the rejected submission itself (reason + appeal live there) so
        // authors with several entries can tell which one it was (UXC-011).
        link: submissionId !== undefined ? { to: `/create/${submissionId}/view`, label: 'View submission' } : undefined,
      }
    }
    case 'appeal_resolved': {
      const reversed = data.outcome === 'reversed'
      return {
        icon: <Sparkles size={15} />,
        title: reversed ? 'Your appeal was approved' : 'Your appeal was reviewed',
        sub: reversed ? 'The decision was reversed.' : 'The original decision stands.',
        tone: reversed ? 'lime' : 'purple',
      }
    }
    case 'community_formed':
      return {
        icon: <Users size={15} />,
        title: communityFormedCopy(data),
        sub: '',
        tone: 'lime',
        link: { to: communityFormedHref(data), label: 'View community' },
      }
    default:
      return { icon: <Sparkles size={15} />, title: 'Notification', sub: '', tone: 'purple' }
  }
}

/**
 * NotificationsPanel — dropdown shown when the user clicks the bell in
 * FlowAppShell. Wired to the real in-app inbox (`/notifications/`): new
 * followers, joke publishes, moderation takedowns, and newly formed communities.
 */
export function NotificationsPanel({
  onClose,
  returnFocusTo,
}: {
  onClose: () => void
  /** Where focus goes on close when nothing focused opened the panel (the
   * `?notifications=open` deep link, or a WebKit click that never focuses the bell). */
  returnFocusTo?: RefObject<HTMLElement | null>
}) {
  const ref = useRef<HTMLDivElement>(null)
  const { isMobile } = useBreakpoint()
  const { data: notifications = [] } = useNotifications()
  const markAllRead = useMarkAllRead()

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      const target = e.target as Element | null
      if (!ref.current || ref.current.contains(target)) return
      // The Appeal dialog is portalled to <body>, i.e. outside `ref`: a tap in
      // it (or on its scrim) must not close the panel — that unmounted the
      // AppealButton and its Modal, so no appeal could ever be sent (UXC-003).
      if (target?.closest?.('[role="dialog"]')) return
      // A scrim tap closes only that dialog. The scrim's own handler has
      // already removed the dialog by the time this listener runs, so the
      // aria-modal check below misses it; the marker survives detachment.
      if (target?.closest?.('[data-modal-scrim]')) return
      if (document.querySelector('[aria-modal="true"]')) return
      onClose()
    }
    function handleKey(e: KeyboardEvent) {
      // A dialog opened from the panel (Appeal) handles its own Escape and
      // marks it handled: only that dialog closes, not the panel (A11Y-012).
      if (e.key === 'Escape' && !e.defaultPrevented) onClose()
    }
    const t = setTimeout(() => {
      document.addEventListener('mousedown', handleClick)
      document.addEventListener('keydown', handleKey)
    }, 0)
    return () => {
      clearTimeout(t)
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [onClose])

  // Return focus to whatever opened the panel (the bell) when it closes, if
  // focus would otherwise drop to <body> (A11Y-012). Separate from the
  // listener effect above, which re-runs whenever `onClose` changes identity.
  // On open, focus moves into the panel so keyboard and screen-reader users land
  // in the dialog they opened (3.3 focus management).
  const openerRef = useRef<HTMLElement | null>(null)
  // Set when the panel closes because focus is leaving it (Tab onto the page):
  // during blur `activeElement` is still <body>, so the close-time refocus
  // below must not pull focus back to the bell and swallow the Tab.
  const focusLeftRef = useRef(false)
  useEffect(() => {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const opener = active && active !== document.body ? active : null
    openerRef.current = opener
    ref.current?.focus({ preventScroll: true })
    const fallback = returnFocusTo?.current ?? null
    return () => {
      if (focusLeftRef.current) return
      const now = document.activeElement
      const target = opener?.isConnected ? opener : fallback?.isConnected ? fallback : null
      if (target && (!now || now === document.body || !now.isConnected)) target.focus()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per open
  }, [])

  // Keyboard parity with the outside-click dismissal: Tabbing out of this
  // non-modal panel onto the page closes it, so a later Escape can never close
  // an off-focus panel and leave the user wondering where it went (3.3). Focus
  // moving to the bell, or into a dialog opened from the panel (Appeal), keeps
  // it open; a null target (window blur, tap on plain text) is not a dismissal.
  function handleBlur(e: React.FocusEvent<HTMLDivElement>) {
    const next = e.relatedTarget
    if (!(next instanceof Element) || ref.current?.contains(next)) return
    if (next.closest('[role="dialog"]')) return
    if ([openerRef.current, returnFocusTo?.current].some((el) => el?.contains(next))) return
    focusLeftRef.current = true
    onClose()
  }

  const items: PanelItem[] = notifications.map(mapNotification)

  // Mobile: a fixed-width dropdown anchored to the bell overflows a phone
  // (the bell sits near the right edge). Pin it to the viewport instead —
  // near-full-width, gutters both sides, so it never runs off-screen.
  const positioned: React.CSSProperties = isMobile
    ? {
        position: 'fixed',
        top: 'calc(64px + env(safe-area-inset-top, 0px))',
        left: 12,
        right: 12,
        width: 'auto',
      }
    : {
        position: 'absolute',
        top: 'calc(100% + 8px)',
        right: 0,
        width: 320,
      }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Notifications"
      tabIndex={-1}
      onBlur={handleBlur}
      className="dropdown-enter"
      style={{
        ...positioned,
        zIndex: 50,
        background: '#fff',
        border: '1px solid #E9E8E7',
        borderRadius: 18,
        boxShadow: '0 16px 40px rgba(15, 14, 18, 0.14)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '14px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#FBFAF7',
          borderBottom: '1px solid #E9E8E7',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Bell size={14} color="#6A1CF6" />
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: 14,
              color: '#1A1A1A',
              letterSpacing: '-0.005em',
            }}
          >
            Notifications
          </span>
        </div>
        <button
          type="button"
          onClick={() => markAllRead.mutate()}
          disabled={markAllRead.isPending || items.length === 0}
          data-testid="mark-all-read"
          style={{
            background: 'none',
            border: 0,
            cursor: items.length === 0 ? 'default' : 'pointer',
            color: '#52525B',
            fontFamily: 'var(--font-mono)',
            fontSize: 10,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            // 44px touch target (3.2); the text stays small.
            minHeight: 44,
            padding: '0 4px',
            opacity: items.length === 0 ? 0.5 : 1,
          }}
          aria-label="Mark all read"
        >
          <Check size={11} /> All read
        </button>
      </div>

      {/* Body */}
      {items.length > 0 ? (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, maxHeight: isMobile ? 'calc(100vh - 180px)' : 360, overflowY: 'auto' }}>
          {items.map((it, i) => (
            <li
              key={i}
              style={{
                padding: '12px 18px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                borderBottom: i < items.length - 1 ? '1px solid #F1EFEC' : '0',
              }}
            >
              <div
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  background:
                    it.tone === 'lime' ? '#CAFD00' : it.tone === 'amber' ? '#FFC965' : '#F2E9FF',
                  color: it.tone === 'lime' ? '#3A4A00' : it.tone === 'amber' ? '#5F4200' : '#6A1CF6',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {it.icon}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13, color: '#1A1A1A' }}>
                  {it.title}
                </div>
                {it.quote && (
                  <div
                    data-testid="notification-quote"
                    title={it.quote}
                    style={{
                      fontSize: 12,
                      fontStyle: 'italic',
                      color: 'var(--color-text-secondary)',
                      marginTop: 2,
                      lineHeight: 1.4,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    &ldquo;{it.quote}&rdquo;
                  </div>
                )}
                {it.sub && (
                  <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2, lineHeight: 1.4 }}>{it.sub}</div>
                )}
                {it.link && (
                  <div>
                    <Link
                      to={it.link.to}
                      onClick={onClose}
                      style={PANEL_ACTION_STYLE}
                    >
                      {it.link.label}
                    </Link>
                  </div>
                )}
                {it.appeal && (
                  <div>
                    {it.appeal.kind === 'joke' && (
                      <AppealButton jokeId={it.appeal.jokeId} label="Appeal" compact />
                    )}
                    {it.appeal.kind === 'submission' && (
                      <AppealButton submissionId={it.appeal.submissionId} label="Appeal" compact />
                    )}
                    {it.appeal.kind === 'review' && (
                      <Link to="/create" style={PANEL_ACTION_STYLE}>
                        Review &amp; appeal
                      </Link>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div style={{ padding: '40px 24px', textAlign: 'center' }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: '#F2E9FF',
              color: '#6A1CF6',
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Sparkles size={20} />
          </div>
          <div
            style={{
              marginTop: 14,
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: 16,
              color: '#1A1A1A',
              letterSpacing: '-0.01em',
            }}
          >
            You're all <em className="wink">caught up.</em>
          </div>
          <p style={{ marginTop: 6, fontSize: 12, color: '#6B7280', maxWidth: 240, marginLeft: 'auto', marginRight: 'auto' }}>
            We'll ping you here when someone follows you, when one of your jokes is
            published or removed, or when a community you're part of forms.
          </p>
        </div>
      )}
    </div>
  )
}
