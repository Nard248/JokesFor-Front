import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

// useAuth is mocked per-test so we can flip anonymous ↔ authenticated.
const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }))
vi.mock('@/features/auth', () => ({ useAuth: mockUseAuth }))

import { LandingPage } from './LandingPage'

function renderLanding() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          {/* Redirect target for the authenticated-user test */}
          <Route path="/flow-canvas" element={<div data-testid="app-home" />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  )
}

/** Collect href values for all rendered links. */
function hrefs() {
  return screen.getAllByRole('link').map((a) => a.getAttribute('href'))
}

describe('LandingPage — anonymous visitor', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false, user: null })
  })

  it('renders the hero headline', () => {
    renderLanding()
    expect(
      screen.getByRole('heading', { level: 1, name: /favorite joke/i }),
    ).toBeInTheDocument()
  })

  // Browse first (decision D-06, UXR-009): reading is free and needs no
  // account, so the primary CTA opens /explore. Before this change every CTA
  // pointed at /register and an anonymous QR visitor could not browse.
  it('primary "Start reading" CTA opens /explore in the hero and the final CTA', () => {
    renderLanding()
    const startCtas = screen.getAllByRole('link', { name: /^start reading/i })
    expect(startCtas).toHaveLength(2)
    startCtas.forEach((el) => expect(el).toHaveAttribute('href', '/explore'))
  })

  it('secondary "Create free account", header "Sign up" and creator CTAs link to /register', () => {
    renderLanding()
    const createCtas = screen.getAllByRole('link', { name: /create free account/i })
    expect(createCtas).toHaveLength(2)
    createCtas.forEach((el) => expect(el).toHaveAttribute('href', '/register'))
    expect(screen.getByRole('link', { name: /^sign up$/i })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('link', { name: /become a creator/i })).toHaveAttribute('href', '/register')
  })

  it('shows the trust line without a daily-quota promise', () => {
    renderLanding()
    expect(screen.getAllByText('Free · no card needed')).toHaveLength(2)
  })

  it('makes no claim the product contradicts (UXR-009 / COPY-004)', () => {
    renderLanding()
    const text = document.body.textContent ?? ''
    // Reading is unlimited: no "10 a day" quota and no "ten jokes, then done".
    expect(text).not.toMatch(/10 fresh jokes/i)
    expect(text).not.toMatch(/ten jokes/i)
    expect(text).not.toMatch(/ten hand-picked/i)
    // Nine formats exist, not six.
    expect(text).not.toMatch(/six (ways|formats)/i)
    expect(screen.getByRole('heading', { level: 2, name: /nine ways to laugh/i })).toBeInTheDocument()
    // AI-screened imports are not human-reviewed: only member jokes are claimed.
    expect(text).not.toMatch(/chosen by a human/i)
    expect(text).not.toMatch(/every joke is (screened|reviewed)/i)
    expect(text).toMatch(/member jokes are reviewed before they go live/i)
    // The AI label claim waits for DWP-02/DWP-15; no professional-comedian claim.
    expect(text).not.toMatch(/AI-written/i)
    expect(text).not.toMatch(/do this for a living/i)
    // English-only MVP: no multi-language or Armenian claims.
    expect(text).not.toMatch(/armenian|languages/i)
  })

  it('page description makes no six-format or hand-picked claim', async () => {
    renderLanding()
    await waitFor(() => {
      const meta = document.head.querySelector('meta[name="description"]')
      expect(meta?.getAttribute('content')).toMatch(/nine formats/i)
    })
    expect(document.head.querySelector('meta[name="description"]')?.getAttribute('content')).not.toMatch(
      /six formats|hand-picked/i,
    )
  })

  it('"Sign in" links to /login', () => {
    renderLanding()
    // Present in both the header and the footer.
    const signIn = screen.getAllByRole('link', { name: /sign in/i })
    expect(signIn.length).toBeGreaterThan(0)
    signIn.forEach((el) => expect(el).toHaveAttribute('href', '/login'))
  })

  it('footer legal links use sentence case', () => {
    renderLanding()
    expect(screen.getByRole('link', { name: 'Cookie policy' })).toHaveAttribute('href', '/cookie-policy')
    expect(screen.getByRole('link', { name: "Children's privacy" })).toHaveAttribute('href', '/childrens-privacy')
  })

  it('footer links to /privacy, /terms and /cookie-policy', () => {
    renderLanding()
    const links = hrefs()
    expect(links).toContain('/privacy')
    expect(links).toContain('/terms')
    expect(links).toContain('/cookie-policy')
  })

  it('footer links to Help and support (D-19), so /support is reachable from the landing', () => {
    renderLanding()
    expect(screen.getByRole('link', { name: 'Help and support' })).toHaveAttribute('href', '/support')
  })

  it('the try-it card reveal works: tap shows "More like this" and a small sign-up link', async () => {
    const user = userEvent.setup()
    renderLanding()

    // The punchline text is always in the DOM (blurred via CSS), so we assert the
    // reveal by the post-reveal links, which only appear after the tap.
    expect(screen.queryByTestId('try-it-signup')).toBeNull()
    expect(screen.queryByTestId('try-it-more')).toBeNull()

    const reveal = screen.getByTestId('try-it-reveal')
    expect(reveal).toHaveAccessibleName(/reveal the punchline/i)
    // WCAG 2.5.3 label in name: no aria-label that hides the visible text.
    expect(reveal).not.toHaveAttribute('aria-label')
    await user.click(reveal)

    // Browse first (D-06): the next step after the reveal is more jokes, with
    // account creation offered as a smaller secondary link.
    const more = screen.getByTestId('try-it-more')
    expect(more).toHaveAccessibleName(/more like this/i)
    expect(more).toHaveAttribute('href', '/explore')
    const signup = screen.getByTestId('try-it-signup')
    expect(signup).toBeInTheDocument()
    expect(signup).toHaveAttribute('href', '/register')
    // Punchline is still rendered (reveal didn't blow up the card).
    expect(screen.getByText(/we'll see about that/i)).toBeInTheDocument()
    // The reveal control is now inert.
    expect(reveal).toBeDisabled()
  })
})

describe('LandingPage — authenticated visitor', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false, user: { username: 'x' } })
  })

  it('redirects into the app instead of showing the pitch', () => {
    renderLanding()
    expect(screen.getByTestId('app-home')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: /favorite joke/i })).toBeNull()
  })
})
