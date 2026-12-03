import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useBreakpoint } from '@/hooks/useBreakpoint'

export interface EditorShellProps {
  formatLabel: string
  onChangeFormat: () => void
  footer: React.ReactNode
  preview: React.ReactNode
  children: React.ReactNode
}

type MobilePane = 'edit' | 'preview'

/** Clears the fixed mobile tab bar (64px + safe area, see FlowAppShell) and the consent banner. */
const MOBILE_FOOTER_BOTTOM = 'calc(64px + env(safe-area-inset-bottom) + var(--consent-h, 0px))'

export function EditorShell({
  formatLabel,
  onChangeFormat,
  footer,
  preview,
  children,
}: EditorShellProps) {
  const [mobilePane, setMobilePane] = useState<MobilePane>('edit')
  const { isMobile } = useBreakpoint()
  const footerRef = useRef<HTMLDivElement>(null)

  // WCAG 2.4.11 Focus Not Obscured: on phones the sticky footer covers the
  // bottom of the viewport, so a control that receives focus behind it (Tab
  // to the language select, a tag summary, an age-rating radio) is scrolled
  // up until it sits fully above the footer.
  useEffect(() => {
    if (!isMobile) return
    // Only keyboard focus is moved. A tap focuses on pointerdown; scrolling
    // then would move the control away before the click lands, so a tapped
    // radio near the footer never got checked.
    let lastPointerDown = 0
    function onPointerDown() {
      lastPointerDown = Date.now()
    }
    function onFocusIn(event: FocusEvent) {
      if (Date.now() - lastPointerDown < 800) return
      const footer = footerRef.current
      const target = event.target
      if (!footer || !(target instanceof HTMLElement) || footer.contains(target)) return
      const footerTop = footer.getBoundingClientRect().top
      const { bottom } = target.getBoundingClientRect()
      if (bottom > footerTop - 8) window.scrollBy({ top: bottom - footerTop + 16 })
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [isMobile])

  return (
    <div className="flex flex-col" style={{ minHeight: 0 }}>
      {/* Header row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 0',
          borderBottom: '1px solid #E9E8E7',
          marginBottom: 16,
          gap: 12,
        }}
      >
        {/* The page's main heading (A11Y-014): same look, real h1. */}
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 16,
            lineHeight: 1.4,
            color: '#1A1A1A',
          }}
        >
          {formatLabel}
        </h1>
        <Button
          variant="pill-outline"
          size="sm"
          onClick={onChangeFormat}
          style={{ height: isMobile ? 44 : undefined }}
        >
          Change format
        </Button>
      </div>

      {/* Mobile toggle — hidden on desktop (md and above) */}
      <div
        className="md:hidden"
        style={{
          display: 'flex',
          gap: 4,
          marginBottom: 14,
          background: '#F3F4F6',
          borderRadius: 12,
          padding: 4,
          width: 'fit-content',
        }}
      >
        <button
          type="button"
          aria-label="Edit"
          onClick={() => setMobilePane('edit')}
          style={{
            border: 'none',
            borderRadius: 10,
            padding: '6px 18px',
            minHeight: 44,
            fontSize: 14,
            fontWeight: mobilePane === 'edit' ? 700 : 400,
            background: mobilePane === 'edit' ? '#fff' : 'transparent',
            color: mobilePane === 'edit' ? '#1A1A1A' : 'var(--color-text-secondary)',
            cursor: 'pointer',
            boxShadow: mobilePane === 'edit' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          Edit
        </button>
        <button
          type="button"
          aria-label="Preview"
          onClick={() => setMobilePane('preview')}
          style={{
            border: 'none',
            borderRadius: 10,
            padding: '6px 18px',
            minHeight: 44,
            fontSize: 14,
            fontWeight: mobilePane === 'preview' ? 700 : 400,
            background: mobilePane === 'preview' ? '#fff' : 'transparent',
            color: mobilePane === 'preview' ? '#1A1A1A' : 'var(--color-text-secondary)',
            cursor: 'pointer',
            boxShadow: mobilePane === 'preview' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          Preview
        </button>
      </div>

      {/* Two-pane layout: stacked on mobile, side-by-side grid on desktop */}
      <div className="md:grid md:grid-cols-2 md:gap-6" style={{ flex: 1, minHeight: 0 }}>
        {/* Editor pane: shown when mobile=edit or always on desktop */}
        <div
          data-testid="editor-pane"
          className={cn(mobilePane === 'edit' ? 'block' : 'hidden', 'md:block')}
          style={{ minWidth: 0 }}
        >
          {children}
        </div>

        {/* Preview pane: shown when mobile=preview or always on desktop */}
        <div
          data-testid="preview-pane"
          className={cn(mobilePane === 'preview' ? 'block' : 'hidden', 'md:block')}
          // A long unbroken word (a pasted URL, a 5,000-character key mash)
          // breaks inside the column instead of widening the whole page.
          style={{ minWidth: 0, overflowWrap: 'anywhere' }}
        >
          {preview}
        </div>
      </div>

      {/* Footer. On phones it sticks just above the bottom tab bar (and the
          consent banner while it is shown) so the save status and Submit stay
          in view while writing (UXC-009). */}
      <div
        ref={footerRef}
        data-testid="editor-footer"
        style={
          isMobile
            ? {
                position: 'sticky',
                bottom: MOBILE_FOOTER_BOTTOM,
                zIndex: 1,
                background: '#fff',
                // The tab bar is ~56px tall but the clearance is 64px, so an 8px
                // strip of scrolled text showed between them; paint it white.
                boxShadow: '0 8px 0 #fff',
                borderTop: '1px solid #E9E8E7',
                marginTop: 16,
                padding: '12px 0',
              }
            : {
                borderTop: '1px solid #E9E8E7',
                marginTop: 16,
                paddingTop: 16,
              }
        }
      >
        {footer}
      </div>
    </div>
  )
}
