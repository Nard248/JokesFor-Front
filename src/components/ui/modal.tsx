import * as React from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** Tabbable elements inside `container`: enabled (a disabled Submit is
 * skipped by the browser's own Tab order, so counting it as "last" let focus
 * leak out of the dialog — A11Y-002), not `tabindex=-1`, not hidden inputs,
 * and rendered. jsdom has no layout (every element has zero client rects), so
 * when nothing measures as rendered we fall back to the enabled list. */
function getFocusable(container: HTMLElement): HTMLElement[] {
  const enabled = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) =>
      !el.matches(':disabled') &&
      el.getAttribute('tabindex') !== '-1' &&
      !(el instanceof HTMLInputElement && el.type === 'hidden') &&
      !el.closest('[hidden], [inert]'),
  )
  const rendered = enabled.filter((el) => el.getClientRects().length > 0)
  return rendered.length > 0 ? rendered : enabled
}

export interface ModalProps {
  open: boolean
  onClose: () => void
  /** Accessible dialog title — rendered as a heading and used as the dialog's accessible name. */
  title?: string
  children: React.ReactNode
  /** Footer actions row (buttons). */
  footer?: React.ReactNode
  className?: string
}

export function Modal({ open, onClose, title, children, footer, className }: ModalProps) {
  const panelRef = React.useRef<HTMLDivElement>(null)
  const lastFocused = React.useRef<HTMLElement | null>(null)
  const onCloseRef = React.useRef(onClose)
  const titleId = React.useId()

  React.useLayoutEffect(() => { onCloseRef.current = onClose })

  // Focus management + body scroll lock — runs only on open/close transitions.
  React.useEffect(() => {
    if (!open) return
    lastFocused.current = document.activeElement as HTMLElement | null
    if (panelRef.current) getFocusable(panelRef.current)[0]?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
      lastFocused.current?.focus()
    }
  }, [open])

  // Keydown: Escape + focus trap. Stable listener (reads onClose via ref).
  // Registered in the CAPTURE phase so it runs before any bubble-phase
  // document listener (e.g. the notifications panel that opened this modal):
  // Escape closes only the modal and is marked handled, so the opener does
  // not close too (A11Y-012).
  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onCloseRef.current()
      }
      if (e.key === 'Tab') trapFocus(e, panelRef.current)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open])

  if (!open) return null

  return createPortal(
    <div
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(26,26,26,0.45)', padding: 16 }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        className={cn('dropdown-enter', className)}
        style={{
          background: '#fff',
          borderRadius: 24,
          maxWidth: 420,
          width: '100%',
          padding: 24,
          boxShadow: '0 30px 60px -15px rgba(46,47,47,0.25)',
          // Fit the viewport (backdrop has 16px padding each side) and scroll
          // inside, so Submit stays reachable on a landscape phone or with a
          // long reason (QA-016).
          maxHeight: 'calc(100dvh - 32px)',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
        }}
      >
        {title && <h2 id={titleId} style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, color: '#1A1A1A', marginBottom: 12 }}>{title}</h2>}
        <div>{children}</div>
        {footer && <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

function trapFocus(e: KeyboardEvent, container: HTMLElement | null) {
  if (!container) return
  const focusable = getFocusable(container)
  if (focusable.length === 0) { e.preventDefault(); return }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement
  // Focus somewhere outside the panel (e.g. on BODY after a control inside
  // was disabled or removed): pull it back in instead of letting Tab walk
  // the page behind the scrim.
  if (!active || !container.contains(active)) {
    e.preventDefault()
    ;(e.shiftKey ? last : first).focus()
    return
  }
  if (focusable.length === 1) { e.preventDefault(); first.focus(); return }
  if (e.shiftKey && active === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus() }
}
