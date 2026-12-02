import * as React from 'react'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { ToastContext, type ToastInput, type ToastVariant } from './toast'

interface ToastItem extends Required<Omit<ToastInput, 'durationMs'>> { id: number; durationMs: number }

const BG: Record<ToastVariant, string> = { default: '#1A1A1A', success: '#3A4A00', error: '#7f1d1d' }
const FG: Record<ToastVariant, string> = { default: '#fff', success: '#CAFD00', error: '#fff' }

/* Placement (MOB-013). The stack used to be a shrink-wrapped box centred with
   translateX(-50%) at top:16, so on a 320px phone a toast was squeezed to
   ~154px and sat over the header's logo and bell for 4 s.
   - The container now spans the viewport with a 16px inset each side, so a
     toast can use the full width and long messages wrap instead of squeezing.
   - It never takes clicks itself (pointer-events:none); only the toasts do, so
     the empty strip does not block the page beneath it.
   - It is anchored to the bottom, clear of the header: at 1440 a top-centred
     toast sat over the Trending/Daily/Favorites links for 4 s too. It stays
     above the cookie banner while that is up (--consent-h) and, on phones,
     above the fixed tab bar (FlowAppShell's MOBILE_BOTTOM_CLEARANCE, 64px). */
const TOAST_INSET = 16
const MOBILE_TOAST_BOTTOM = `calc(64px + env(safe-area-inset-bottom) + var(--consent-h, 0px) + ${TOAST_INSET / 2}px)`
const TOAST_BOTTOM = `calc(var(--consent-h, 0px) + ${TOAST_INSET}px)`

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { isMobile } = useBreakpoint()
  const [items, setItems] = React.useState<ToastItem[]>([])
  const idRef = React.useRef(0)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const timers = React.useRef(new Map<number, any>())

  const remove = React.useCallback((id: number) => {
    const handle = timers.current.get(id)
    if (handle !== undefined) {
      window.clearTimeout(handle)
      timers.current.delete(id)
    }
    setItems((xs) => xs.filter((t) => t.id !== id))
  }, [])

  const toast = React.useCallback((input: ToastInput) => {
    const item: ToastItem = { id: ++idRef.current, message: input.message, variant: input.variant ?? 'default', durationMs: input.durationMs ?? 4000 }
    setItems((xs) => [...xs, item])
    timers.current.set(item.id, window.setTimeout(() => remove(item.id), item.durationMs))
  }, [remove])

  // Clear any pending timers if the provider unmounts.
  React.useEffect(() => {
    const map = timers.current
    return () => { map.forEach((h) => window.clearTimeout(h)); map.clear() }
  }, [])

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div role="region" aria-live="polite" aria-label="Notifications"
        style={{
          position: 'fixed', left: TOAST_INSET, right: TOAST_INSET, zIndex: 200,
          bottom: isMobile ? MOBILE_TOAST_BOTTOM : TOAST_BOTTOM,
          display: 'flex', flexDirection: 'column', gap: 8,
          // Phones: full-width toasts. Wider screens: a centred column.
          alignItems: isMobile ? 'stretch' : 'center',
          pointerEvents: 'none',
        }}>
        {items.map((t) => (
          <div key={t.id} className="dropdown-enter"
            style={{ pointerEvents: 'auto', maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere', textAlign: 'center', background: BG[t.variant], color: FG[t.variant], padding: '10px 16px', borderRadius: isMobile ? 'var(--radius-card-sm)' : 9999, fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 13, boxShadow: '0 10px 30px rgba(26,26,26,0.25)' }}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
