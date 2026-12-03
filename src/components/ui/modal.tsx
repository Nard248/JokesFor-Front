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
  const list = rendered.length > 0 ? rendered : enabled
  // A named radio group is one Tab stop (its checked radio, else its first);
  // arrow keys move within it natively.
  return list.filter((el) => {
    if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || !el.name) return true
    const group = list.filter(
      (o): o is HTMLInputElement => o instanceof HTMLInputElement && o.type === 'radio' && o.name === el.name,
    )
    const checked = group.find((o) => o.checked)
    return checked ? el === checked : el === group[0]
  })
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
      // Lets outside-click handlers (e.g. NotificationsPanel) recognise a scrim
      // tap even after this node has been removed by the close it triggered.
      data-modal-scrim=""
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return
        // Without this the press's default action runs after the close and
        // moves focus to <body>, undoing the return to the trigger (A11Y-012).
        e.preventDefault()
        onClose()
      }}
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
  // Tab is always moved by hand inside an open modal. Leaving it to the
  // browser leaks focus wherever its tab order differs from ours: WebKit's
  // default Tab skips buttons, so from the last field it jumped straight out
  // of the dialog to <body> (A11Y-002).
  e.preventDefault()
  if (focusable.length === 0) return
  const active = document.activeElement
  const index = active ? focusable.indexOf(active as HTMLElement) : -1
  let next: number
  if (index === -1) {
    // Focus is outside the panel, or on an element inside it that is not a
    // Tab stop (a radio other than its group's stop, the panel itself).
    const inside = active && container.contains(active)
    const after = inside ? focusable.findIndex((el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) : -1
    if (!inside) next = e.shiftKey ? focusable.length - 1 : 0
    else if (e.shiftKey) next = after === -1 ? focusable.length - 1 : (after - 1 + focusable.length) % focusable.length
    else next = after === -1 ? 0 : after
  } else {
    next = (index + (e.shiftKey ? -1 : 1) + focusable.length) % focusable.length
  }
  focusable[next].focus()
}
