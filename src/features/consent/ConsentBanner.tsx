import { useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'

import { useBreakpoint } from '@/hooks/useBreakpoint'

import { useConsent } from './useConsent'

/** CSS custom property carrying the banner's height while it is on screen.
 *
 *  The banner is `position: fixed` at `bottom: 0` with `z-index: 9999`, and
 *  nothing reserved room for it, so it covered whatever sat at the bottom of
 *  the viewport: onboarding's "Continue" (the last element on a scrolling page,
 *  so scrolling it into view put it directly under the banner) and, at mobile
 *  widths, the whole of `nav.flow-tabbar`. Both were enabled but unclickable —
 *  `elementFromPoint` returned the banner's own button — and both hit only
 *  users who had not dismissed the banner yet, i.e. every new user, on the
 *  activation path.
 *
 *  Publishing the height lets the app shell pad its content and the tab bar sit
 *  above the banner, instead of every layout guessing a magic number.
 */
const CONSENT_HEIGHT_VAR = '--consent-h'

/** Touch-target floor for the two decisions (Docs/RESPONSIVE.md, MOB-006). */
const BUTTON_MIN_HEIGHT = 44

/* Layout (MOB-007): the banner used to wrap its long copy onto its own row and
   push the buttons onto a second one, so it took 163px of a 320x568 screen,
   142px at 390x844 and 121px at 844x390 -- a third of every QR visitor's first
   screen. Now the copy shrinks beside the buttons (they never wrap below it),
   and below 640px the copy is a single sentence with tighter padding, which
   keeps the banner at <= 88px on a 390px phone (<= 100px at 320). */

export function ConsentBanner() {
  const { decided, accept, reject } = useConsent()
  const { isMobile } = useBreakpoint()
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const root = document.documentElement
    if (decided || !ref.current) {
      root.style.setProperty(CONSENT_HEIGHT_VAR, '0px')
      return
    }
    const publish = () => {
      const h = ref.current?.getBoundingClientRect().height ?? 0
      root.style.setProperty(CONSENT_HEIGHT_VAR, `${Math.round(h)}px`)
    }
    publish()
    // The copy wraps at narrow widths, so the height is not a constant.
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(publish) : null
    if (observer && ref.current) observer.observe(ref.current)
    window.addEventListener('resize', publish)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', publish)
    }
  }, [decided])

  // Never leave the reservation behind if the banner unmounts.
  useEffect(
    () => () => document.documentElement.style.setProperty(CONSENT_HEIGHT_VAR, '0px'),
    [],
  )

  if (decided) return null

  // The banner unmounts on Accept/Reject, which dropped keyboard focus to
  // <body> and restarted the tab order from the top (rule 3.3). Hand focus to
  // the page's <main> first, so the next Tab continues into the content.
  const decide = (choose: () => void) => () => {
    const hadFocus = ref.current?.contains(document.activeElement) ?? false
    choose()
    if (!hadFocus) return
    const main = document.querySelector<HTMLElement>('main')
    if (!main) return
    const added = !main.hasAttribute('tabindex')
    if (added) {
      main.setAttribute('tabindex', '-1')
      main.style.outline = 'none'
      main.addEventListener('blur', () => {
        main.removeAttribute('tabindex')
        main.style.outline = ''
      }, { once: true })
    }
    main.focus({ preventScroll: true })
  }

  const buttonBase: CSSProperties = {
    minHeight: BUTTON_MIN_HEIGHT,
    padding: isMobile ? '0 12px' : '0 16px',
    borderRadius: 6,
    cursor: 'pointer',
    fontSize: 14,
    whiteSpace: 'nowrap',
  }

  return (
    <div
      ref={ref}
      role="region"
      aria-label="Cookie consent"
      data-consent-banner=""
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        background: '#1A1A1A',
        color: '#F9F9F8',
        padding: isMobile ? '10px 16px' : '14px 24px',
        display: 'flex',
        alignItems: 'center',
        gap: isMobile ? 10 : 12,
        justifyContent: 'space-between',
        // 14px is the floor for dense copy (standard 3.1); the phone banner stays
        // compact through its shorter sentence and padding, not smaller text.
        fontSize: 14,
        lineHeight: 1.4,
      }}
    >
      <span style={{ flex: '1 1 auto', minWidth: 0 }}>
        {isMobile
          ? 'We use essential cookies; analytics only if you accept.'
          : 'We use essential cookies to run the site. With your consent we also use analytics cookies to improve your experience.'}{' '}
        <a
          href="/cookie-policy"
          style={{ color: '#CAFD00', textDecoration: 'underline' }}
        >
          Cookie Policy
        </a>
      </span>
      <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
        <button
          type="button"
          onClick={decide(reject)}
          style={{
            ...buttonBase,
            border: '1px solid #555',
            background: 'transparent',
            color: '#F9F9F8',
          }}
        >
          Reject
        </button>
        <button
          type="button"
          onClick={decide(accept)}
          style={{
            ...buttonBase,
            border: 'none',
            background: '#CAFD00',
            color: '#1A1A1A',
            fontWeight: 700,
          }}
        >
          Accept
        </button>
      </div>
    </div>
  )
}
