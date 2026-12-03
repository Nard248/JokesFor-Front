import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'

const vibe = (slug: string) => ({ slug, label: slug, subtitle: '', icon: '*', swatch_bg: '#000', swatch_fg: '#fff' })
const catalog = ['dad', 'nerd', 'dark', 'surreal'].map(vibe)
const refetchCatalog = vi.fn()
let catalogState: () => { data: typeof catalog | undefined; isError?: boolean; refetch?: () => void } = () => ({ data: catalog })
let myVibes: { vibe: { slug: string } }[] | undefined
const mutateVibes = vi.fn()
const mutatePrefs = vi.fn()
let breakpoint = { isMobile: false, isTablet: false, isDesktop: true, width: 1440 }

vi.mock('@/features/vibes', () => ({
  useVibesCatalog: () => catalogState(),
  useMyVibes: () => ({ data: myVibes }),
  useUpdateMyVibes: () => ({ mutate: mutateVibes, isPending: false }),
}))
vi.mock('@/features/preferences', () => ({ useUpdatePreferences: () => ({ mutate: mutatePrefs, isPending: false }) }))
vi.mock('@/hooks/useBreakpoint', () => ({ useBreakpoint: () => breakpoint }))

import { FlowPage } from './FlowPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/flow']}>
      <Routes>
        <Route path="/flow" element={<FlowPage />} />
        <Route path="/flow-canvas" element={<p>canvas page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const pressed = (name: string) => screen.getByRole('button', { name: new RegExp(`^\\*\\s*${name}`) }).getAttribute('aria-pressed')
const SAVED = [{ vibe: { slug: 'dad' } }, { vibe: { slug: 'nerd' } }, { vibe: { slug: 'dark' } }]

beforeEach(() => {
  vi.clearAllMocks()
  myVibes = undefined
  breakpoint = { isMobile: false, isTablet: false, isDesktop: true, width: 1440 }
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('FlowPage — vibes step', () => {
  it('pre-selects the saved vibes (resume) and submits them unchanged', () => {
    myVibes = SAVED
    renderPage()
    expect(pressed('dad')).toBe('true')
    expect(pressed('surreal')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(mutateVibes).toHaveBeenCalledWith(['dad', 'nerd', 'dark'], expect.anything())
  })

  it('applies toggles on top of the saved selection', () => {
    myVibes = SAVED
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /^\*\s*dad/ }))
    fireEvent.click(screen.getByRole('button', { name: /^\*\s*surreal/ }))
    expect(pressed('dad')).toBe('false')
    expect(pressed('surreal')).toBe('true')
  })

  it('starts empty for a first-time reader', () => {
    renderPage()
    expect(pressed('dad')).toBe('false')
    expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled()
  })
})

describe('FlowPage — single optional screen (D-07)', () => {
  it('is one optional screen: eyebrow, h1, Skip, no step counter or Back', () => {
    renderPage()
    expect(screen.getByText('Optional · takes 10 seconds')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: /flavor of funny/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /skip/i })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/step \d of/i)
    expect(screen.queryByRole('button', { name: /back/i })).not.toBeInTheDocument()
  })

  it('makes no push, delivery-time or streak-forecast promises', () => {
    renderPage()
    const text = document.body.textContent ?? ''
    expect(text).not.toMatch(/9:00|09:00|4:00 AM|8 PM/i)
    expect(text).not.toMatch(/forecast|streak|push|notification|ritual/i)
  })

  it('Skip goes straight to the canvas without saving anything', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /skip/i }))
    expect(screen.getByText('canvas page')).toBeInTheDocument()
    expect(mutateVibes).not.toHaveBeenCalled()
    expect(mutatePrefs).not.toHaveBeenCalled()
  })

  it('Continue PUTs vibes, then PATCHes only onboarding_completed, then opens the canvas', () => {
    myVibes = SAVED
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    expect(mutatePrefs).not.toHaveBeenCalled()

    const vibesOpts = mutateVibes.mock.calls[0][1] as { onSuccess: () => void }
    act(() => vibesOpts.onSuccess())
    expect(mutatePrefs).toHaveBeenCalledTimes(1)
    // Exactly the completion flag: no notification_*, no streak_saver.
    expect(mutatePrefs.mock.calls[0][0]).toStrictEqual({ onboardingCompleted: true })

    const prefsOpts = mutatePrefs.mock.calls[0][1] as { onSettled: () => void }
    act(() => prefsOpts.onSettled())
    expect(screen.getByText('canvas page')).toBeInTheDocument()
  })

  it('the PATCH body on the wire is only {onboarding_completed: true}', async () => {
    myVibes = SAVED
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    ;(mutateVibes.mock.calls[0][1] as { onSuccess: () => void }).onSuccess()
    const payload = mutatePrefs.mock.calls[0][0]

    // Feed the page's payload through the real adapter (real-API mode) and
    // capture exactly what the transport would PATCH.
    vi.resetModules()
    vi.stubEnv('VITE_API_URL', 'http://x/api/v1')
    vi.stubEnv('VITE_USE_MOCKS', 'false')
    const { preferencesAdapter } = await vi.importActual<typeof import('@/lib/api-adapter')>('@/lib/api-adapter')
    const transport = { get: vi.fn(), update: vi.fn().mockResolvedValue({}) }
    await preferencesAdapter.update(payload, transport)
    const body = JSON.parse(JSON.stringify(transport.update.mock.calls[0][0]))
    expect(body).toStrictEqual({ onboarding_completed: true })
  })

  it('keeps the reader on the page with a recoverable error when saving vibes fails', async () => {
    myVibes = SAVED
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /continue/i }))
    const opts = mutateVibes.mock.calls[0][1] as { onError: (e: unknown) => void }
    act(() => opts.onError(new Error('boom')))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/could not save your vibes/i)
    // In the sticky footer next to Continue, so it is visible on a phone.
    expect(alert.closest('footer')).not.toBeNull()
    expect(mutatePrefs).not.toHaveBeenCalled()
    expect(screen.queryByText('canvas page')).not.toBeInTheDocument()
  })
})

describe('FlowPage — vibes catalog fails to load', () => {
  afterEach(() => {
    catalogState = () => ({ data: catalog })
  })

  it('says so and offers Try again instead of an empty grid', () => {
    catalogState = () => ({ data: undefined, isError: true, refetch: refetchCatalog })
    renderPage()
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load the vibes.")
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetchCatalog).toHaveBeenCalled()
  })
})

describe('FlowPage — mobile layout (UXR-006)', () => {
  beforeEach(() => {
    breakpoint = { isMobile: true, isTablet: false, isDesktop: false, width: 390 }
  })

  it('uses ≤ 24px side padding on mobile instead of the fixed 88px', () => {
    renderPage()
    const main = screen.getByRole('main')
    expect(parseFloat(main.style.paddingLeft)).toBeLessThanOrEqual(24)
    expect(parseFloat(main.style.paddingRight)).toBeLessThanOrEqual(24)
  })

  it('lays the vibes out 2-up on mobile', () => {
    renderPage()
    expect(screen.getByTestId('vibe-grid').style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))')
  })

  it('keeps Continue in a sticky footer', () => {
    renderPage()
    const footer = screen.getByRole('button', { name: /continue/i }).closest('footer') as HTMLElement
    expect(footer).not.toBeNull()
    expect(footer.style.position).toBe('sticky')
    expect(footer.style.bottom).toBe('0px')
  })
})

describe('FlowPage — selected card text contrast (WP-10 r1b)', () => {
  it('a light swatch whose seeded text colour fails 4.5:1 (Surreal, white on #AC8EFF) uses ink instead', () => {
    const saved = catalogState
    catalogState = () => ({ data: [{ ...vibe('surreal'), swatch_bg: '#AC8EFF', swatch_fg: '#FFFFFF' }] })
    try {
      renderPage()
      const card = screen.getByRole('button', { name: /^\*\s*surreal/ })
      fireEvent.click(card)
      expect(card).toHaveStyle({ color: '#1A1A1A' })
    } finally {
      catalogState = saved
    }
  })
})

describe('FlowPage — phone sticky footer offers Skip (WP-10 r1b)', () => {
  it('on a phone the footer has Skip next to Continue, because the header Skip scrolls away', () => {
    breakpoint = { isMobile: true, isTablet: false, isDesktop: false, width: 390 }
    renderPage()
    const footer = document.querySelector('footer')!
    const skip = within(footer).getByRole('button', { name: 'Skip' })
    expect(within(footer).getByRole('button', { name: /continue/i })).toBeInTheDocument()
    fireEvent.click(skip)
    expect(screen.getByText('canvas page')).toBeInTheDocument()
  })
})
