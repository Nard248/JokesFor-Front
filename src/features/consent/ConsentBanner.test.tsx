import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ConsentBanner } from './ConsentBanner'

// The banner is position:fixed with z-index 9999 and the page reserved no space
// for it, so it sat on top of whatever was at the bottom of the viewport:
//  - desktop: onboarding's "Continue" is the last element on a scrolling page,
//    so scrolling it into view landed it under the banner -- enabled but
//    unclickable (elementFromPoint returned the banner's "Accept").
//  - mobile 375x812: it fully covered nav.flow-tabbar (z-index 40), so a
//    first-time visitor could not press any primary navigation tab.
// Both hit only users who had not yet dismissed the banner -- i.e. every new
// user, on the activation path. The fix publishes the banner's height as
// --consent-h so the shell and the tab bar can reserve room for it.

beforeEach(() => {
  localStorage.clear()
  document.documentElement.style.removeProperty('--consent-h')
  // jsdom reports 0 for every measurement; pin a height so the effect has
  // something real to publish.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    height: 67, width: 1440, top: 745, bottom: 812, left: 0, right: 1440, x: 0, y: 745,
    toJSON: () => ({}),
  } as DOMRect)
})

describe('ConsentBanner space reservation', () => {
  it('publishes its height so the page can reserve room while it is visible', () => {
    render(<ConsentBanner />)

    expect(screen.getByRole('region', { name: 'Cookie consent' })).toBeInTheDocument()
    expect(
      document.documentElement.style.getPropertyValue('--consent-h'),
    ).toBe('67px')
  })

  it('releases the reserved space once the user decides', async () => {
    const user = userEvent.setup()
    render(<ConsentBanner />)

    await user.click(screen.getByRole('button', { name: 'Reject' }))

    expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull()
    expect(
      document.documentElement.style.getPropertyValue('--consent-h'),
    ).toBe('0px')
  })
})

// MOB-007 / MOB-006: on phones the banner took 142-163px (a third of a small
// screen) because its long copy pushed the buttons onto a second row, and the
// buttons were 39px tall. Below 640px it is now one sentence beside 44px
// buttons; it must keep publishing --consent-h for the shell and the tab bar.
function setViewport(mobile: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    // useBreakpoint asks for `(max-width: 639.98px)` (mobile) and
    // `(min-width: 1024px)` (desktop).
    matches: query.includes('max-width') ? mobile : !mobile,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('ConsentBanner compact phone layout', () => {
  afterEach(() => {
    // @ts-expect-error -- remove the stub so other tests get the desktop default.
    delete window.matchMedia
  })

  it('keeps the buttons on the copy row with 44px targets on phones', () => {
    setViewport(true)
    render(<ConsentBanner />)

    const banner = screen.getByRole('region', { name: 'Cookie consent' })
    expect(banner.style.flexWrap).not.toBe('wrap')
    expect(banner.style.padding).toBe('10px 16px')
    // MOB-007: compact, but never below the 14px copy floor (standard 3.1).
    expect(banner.style.fontSize).toBe('14px')
    for (const name of ['Reject', 'Accept']) {
      expect(screen.getByRole('button', { name }).style.minHeight).toBe('44px')
    }
    // One sentence plus the policy link, not the two-sentence desktop copy.
    expect(banner).toHaveTextContent(
      'We use essential cookies; analytics only if you accept. Cookie Policy',
    )
    expect(screen.getByRole('link', { name: 'Cookie Policy' })).toHaveAttribute(
      'href',
      '/cookie-policy',
    )
    expect(document.documentElement.style.getPropertyValue('--consent-h')).toBe('67px')
  })

  it('keeps the full copy and 44px buttons on wider screens', () => {
    setViewport(false)
    render(<ConsentBanner />)

    const banner = screen.getByRole('region', { name: 'Cookie consent' })
    expect(banner).toHaveTextContent(/With your consent we also use analytics cookies/)
    expect(banner.style.flexWrap).not.toBe('wrap')
    for (const name of ['Reject', 'Accept']) {
      expect(screen.getByRole('button', { name }).style.minHeight).toBe('44px')
    }
  })
})

describe('ConsentBanner keyboard focus after deciding (WP-26 r1b, rule 3.3)', () => {
  it('Accept by keyboard hands focus to <main> instead of dropping it to <body>', async () => {
    const user = userEvent.setup()
    render(
      <>
        <main>
          <a href="/explore">First content link</a>
        </main>
        <ConsentBanner />
      </>,
    )
    screen.getByRole('button', { name: 'Accept' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('region', { name: 'Cookie consent' })).toBeNull()
    expect(document.activeElement?.tagName).toBe('MAIN')
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'First content link' }))
  })
})
