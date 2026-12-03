import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EditorShell } from './EditorShell'

// Default desktop; flip to mobile per test.
const DESKTOP = { isMobile: false, isTablet: false, isDesktop: true, width: 1280 }
const mockUseBreakpoint = vi.fn(() => DESKTOP)
vi.mock('@/hooks/useBreakpoint', () => ({
  useBreakpoint: () => mockUseBreakpoint(),
  BREAKPOINTS: { mobile: 640, desktop: 1024 },
}))
const setMobile = () =>
  mockUseBreakpoint.mockReturnValue({ isMobile: true, isTablet: false, isDesktop: false, width: 390 })

function makeProps(overrides: Partial<Parameters<typeof EditorShell>[0]> = {}) {
  return {
    formatLabel: 'One-liner',
    onChangeFormat: vi.fn(),
    footer: <div>Footer content</div>,
    preview: <div>Preview content</div>,
    children: <div>Editor content</div>,
    ...overrides,
  }
}

describe('EditorShell', () => {
  it('renders the format label', () => {
    render(<EditorShell {...makeProps()} />)
    expect(screen.getByText('One-liner')).toBeInTheDocument()
  })

  it('renders children (editor content)', () => {
    render(<EditorShell {...makeProps()} />)
    expect(screen.getByText('Editor content')).toBeInTheDocument()
  })

  it('renders preview content', () => {
    render(<EditorShell {...makeProps()} />)
    expect(screen.getByText('Preview content')).toBeInTheDocument()
  })

  it('the preview column breaks a long unbroken word instead of widening the page (WP-11 r1b)', () => {
    render(<EditorShell {...makeProps()} />)
    const pane = screen.getByTestId('preview-pane')
    expect(pane.style.overflowWrap).toBe('anywhere')
    expect(pane.style.minWidth).toBe('0')
  })

  it('the phone footer paints the strip between it and the tab bar (no text showing through, WP-20 r1b)', () => {
    setMobile()
    render(<EditorShell {...makeProps()} />)
    expect(screen.getByTestId('editor-footer').style.boxShadow).toContain('8px')
  })

  it('renders footer content', () => {
    render(<EditorShell {...makeProps()} />)
    expect(screen.getByText('Footer content')).toBeInTheDocument()
  })

  it('clicking "Change format" calls onChangeFormat', () => {
    const onChangeFormat = vi.fn()
    render(<EditorShell {...makeProps({ onChangeFormat })} />)
    fireEvent.click(screen.getByRole('button', { name: /change format/i }))
    expect(onChangeFormat).toHaveBeenCalled()
  })

  it('mobile toggle: clicking Preview switches editor pane to hidden and preview pane to block', () => {
    render(<EditorShell {...makeProps()} />)
    fireEvent.click(screen.getByRole('button', { name: /^preview$/i }))
    const editorPane = screen.getByTestId('editor-pane')
    const previewPane = screen.getByTestId('preview-pane')
    // In jsdom md: variants don't apply — check the mobile-state class
    expect(editorPane.className).toContain('hidden')
    expect(previewPane.className).toContain('block')
  })

  it('mobile toggle: clicking Edit after Preview switches back', () => {
    render(<EditorShell {...makeProps()} />)
    // Switch to preview
    fireEvent.click(screen.getByRole('button', { name: /^preview$/i }))
    // Switch back to edit
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }))
    const editorPane = screen.getByTestId('editor-pane')
    expect(editorPane.className).toContain('block')
    expect(screen.getByText('Editor content')).toBeInTheDocument()
  })

  it('toggle wrapper has md:hidden class (hidden on desktop)', () => {
    render(<EditorShell {...makeProps()} />)
    const editBtn = screen.getByRole('button', { name: /^edit$/i })
    // The toggle wrapper is the parent of the Edit button
    const toggleWrapper = editBtn.closest('div')!
    expect(toggleWrapper.className).toContain('md:hidden')
  })

  it('both panes carry md:block class (always visible on desktop)', () => {
    render(<EditorShell {...makeProps()} />)
    const editorPane = screen.getByTestId('editor-pane')
    const previewPane = screen.getByTestId('preview-pane')
    expect(editorPane.className).toContain('md:block')
    expect(previewPane.className).toContain('md:block')
  })
})

describe('EditorShell heading and footer', () => {
  beforeEach(() => {
    mockUseBreakpoint.mockReturnValue(DESKTOP)
  })

  it('renders the format label as the page h1 (A11Y-014)', () => {
    render(<EditorShell {...makeProps()} />)
    expect(screen.getByRole('heading', { level: 1, name: 'One-liner' })).toBeInTheDocument()
  })

  it('on mobile the footer is sticky above the tab bar with a white background (UXC-009)', () => {
    setMobile()
    render(<EditorShell {...makeProps()} />)
    const footer = screen.getByTestId('editor-footer')
    expect(footer).toContainElement(screen.getByText('Footer content'))
    expect(footer.style.position).toBe('sticky')
    expect(footer.style.bottom).toContain('64px')
    expect(footer.style.bottom).toContain('safe-area-inset-bottom')
    expect(footer.style.background).toMatch(/#fff|rgb\(255, 255, 255\)/)
  })

  it('on desktop the footer stays in the normal flow', () => {
    render(<EditorShell {...makeProps()} />)
    expect(screen.getByTestId('editor-footer').style.position).toBe('')
  })

  it('the inactive Edit/Preview toggle uses the secondary text token (contrast >= 4.5:1 on its grey track)', () => {
    render(<EditorShell {...makeProps()} />)
    expect(screen.getByRole('button', { name: /^preview$/i }).style.color).toBe('var(--color-text-secondary)')
  })
})

describe('EditorShell sticky footer never hides keyboard focus (WCAG 2.4.11)', () => {
  it('scrolls a control focused behind the phone footer up above it', () => {
    setMobile()
    render(<EditorShell {...makeProps({ children: <select aria-label="Joke language"><option>English</option></select> })} />)
    const footer = screen.getByTestId('editor-footer')
    const select = screen.getByRole('combobox', { name: 'Joke language' })
    footer.getBoundingClientRect = () => ({ top: 607, bottom: 676 }) as DOMRect
    select.getBoundingClientRect = () => ({ top: 624, bottom: 668 }) as DOMRect
    const scrollBy = vi.fn()
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy
    select.focus()
    expect(scrollBy).toHaveBeenCalledWith({ top: 668 - 607 + 16 })
  })

  it('leaves a control that is already clear of the footer alone', () => {
    setMobile()
    render(<EditorShell {...makeProps({ children: <input aria-label="Setup" /> })} />)
    screen.getByTestId('editor-footer').getBoundingClientRect = () => ({ top: 607, bottom: 676 }) as DOMRect
    const input = screen.getByRole('textbox', { name: 'Setup' })
    input.getBoundingClientRect = () => ({ top: 200, bottom: 244 }) as DOMRect
    const scrollBy = vi.fn()
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy
    input.focus()
    expect(scrollBy).not.toHaveBeenCalled()
  })
})

describe('EditorShell sticky footer and taps', () => {
  it('does not scroll a control focused by a tap (the click must still land on it)', () => {
    setMobile()
    render(<EditorShell {...makeProps({ children: <input type="radio" aria-label="Everyone" /> })} />)
    screen.getByTestId('editor-footer').getBoundingClientRect = () => ({ top: 607, bottom: 676 }) as DOMRect
    const radio = screen.getByRole('radio', { name: 'Everyone' })
    radio.getBoundingClientRect = () => ({ top: 640, bottom: 660 }) as DOMRect
    const scrollBy = vi.fn()
    window.scrollBy = scrollBy as unknown as typeof window.scrollBy
    fireEvent.pointerDown(radio)
    radio.focus()
    expect(scrollBy).not.toHaveBeenCalled()
  })
})
