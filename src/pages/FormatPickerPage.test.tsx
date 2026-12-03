/**
 * FormatPickerPage tests.
 *
 * FlowAppShell is mocked to a passthrough.
 * useFormats is mocked so we can control data per test.
 */
import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { FormatRule } from '@/features/create'

// ── Passthrough mock for FlowAppShell ────────────────────────────────────────
vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))

// ── Mock useFormats ──────────────────────────────────────────────────────────
const mockUseFormats = vi.fn()

vi.mock('@/features/create', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/create')>()
  return {
    ...original,
    useFormats: () => mockUseFormats(),
  }
})

import { FormatPickerPage } from './FormatPickerPage'

const MOCK_FORMATS: FormatRule[] = [
  { id: 1, slug: 'oneliner', name: 'One-liner', description: 'A single witty sentence.', required_fields: ['text'], forbidden_fields: [], constraints: {} },
  { id: 2, slug: 'setup', name: 'Setup → Punchline', description: 'A classic two-part joke.', required_fields: ['setup', 'punchline'], forbidden_fields: [], constraints: {} },
  { id: 3, slug: 'knock', name: 'Knock-knock', description: 'Call-and-response format.', required_fields: ['lines'], forbidden_fields: [], constraints: {} },
  { id: 4, slug: 'story', name: 'Story', description: 'A narrative joke.', required_fields: ['text'], forbidden_fields: [], constraints: {} },
  { id: 5, slug: 'anti', name: 'Anti-joke', description: 'Subverts expectations.', required_fields: ['setup', 'punchline'], forbidden_fields: [], constraints: {} },
  { id: 6, slug: 'observ', name: 'Observational', description: 'A wry observation.', required_fields: ['text'], forbidden_fields: [], constraints: {} },
]

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/create/new']}>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  mockUseFormats.mockReturnValue({
    data: MOCK_FORMATS,
    isLoading: false,
    isError: false,
  })
})

describe('FormatPickerPage', () => {
  it('renders "Pick a format" heading', () => {
    const Wrapper = makeWrapper()
    render(<FormatPickerPage />, { wrapper: Wrapper })

    expect(screen.getByText(/pick a format/i)).toBeDefined()
  })

  it('renders 6 format tiles when formats are loaded', () => {
    const Wrapper = makeWrapper()
    render(<FormatPickerPage />, { wrapper: Wrapper })

    // FormatTile renders role="button"
    const tiles = screen.getAllByRole('button').filter((b) => b.getAttribute('tabindex') === '0')
    expect(tiles.length).toBe(6)
  })

  it('renders a Back link to /create', () => {
    const Wrapper = makeWrapper()
    render(<FormatPickerPage />, { wrapper: Wrapper })

    const backLinks = screen.getAllByRole('link')
    const backLink = backLinks.find((l) => l.getAttribute('href') === '/create')
    expect(backLink).toBeDefined()
    // A 44px target like the editor's Back link, not a 21px text line (rule 3.2).
    expect(backLink).toHaveStyle({ minHeight: '44px' })
  })

  it('shows skeleton tiles while loading', () => {
    mockUseFormats.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    })

    const Wrapper = makeWrapper()
    render(<FormatPickerPage />, { wrapper: Wrapper })

    const skeletons = document.querySelectorAll('[data-slot="skeleton"]')
    expect(skeletons.length).toBeGreaterThanOrEqual(6)
  })

  it('falls back to 7 tiles on error — pinned to the formats live in prod (no video/audio)', () => {
    mockUseFormats.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    })

    const Wrapper = makeWrapper()
    render(<FormatPickerPage />, { wrapper: Wrapper })

    // Fallback is pinned to the 7 prod-deployed formats (6 text + image) — the
    // real catalog serves video/audio too once wave-2 deploys, but showing
    // them from the static fallback would let a draft-create 400 on a format
    // the backend doesn't have yet.
    const tiles = screen.getAllByRole('button').filter((b) => b.getAttribute('tabindex') === '0')
    expect(tiles.length).toBe(7)
    expect(screen.queryByText('Video')).not.toBeInTheDocument()
    expect(screen.queryByText('Audio')).not.toBeInTheDocument()
  })

  it('clicking a tile navigates to /create/new/:slug', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/create/new']}>
          <Routes>
            <Route path="/create/new" element={<FormatPickerPage />} />
            <Route
              path="/create/new/:slug"
              element={<div data-testid="editor-page">editor</div>}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )

    // Click the first tile (oneliner)
    const tiles = screen.getAllByRole('button').filter((b) => b.getAttribute('tabindex') === '0')
    tiles[0].click()

    await waitFor(() => {
      expect(screen.getByTestId('editor-page')).toBeDefined()
    })
  })

  it('carries ?theme= from a "Write a <Theme> joke" link through to the editor URL', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })

    function EditorProbe() {
      const location = useLocation()
      return <div data-testid="editor-page">{location.pathname + location.search}</div>
    }

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/create/new?theme=puns']}>
          <Routes>
            <Route path="/create/new" element={<FormatPickerPage />} />
            <Route path="/create/new/:slug" element={<EditorProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    )

    const tiles = screen.getAllByRole('button').filter((b) => b.getAttribute('tabindex') === '0')
    tiles[0].click()

    await waitFor(() => {
      expect(screen.getByTestId('editor-page').textContent).toBe('/create/new/oneliner?theme=puns')
    })
  })

  // UXC-018: the catalog arrives alphabetical; One-liner must lead, media last.
  it('orders tiles One-liner first, text formats before media, whatever the catalog order', () => {
    const rule = (id: number, slug: string, name: string): FormatRule => ({
      id, slug: slug as FormatRule['slug'], name, description: '', required_fields: [], forbidden_fields: [], constraints: {},
    })
    // Alphabetical by name, as the API serves it.
    mockUseFormats.mockReturnValue({
      data: [
        rule(5, 'anti', 'Anti-joke'),
        rule(9, 'audio', 'Audio'),
        rule(7, 'image', 'Image'),
        rule(3, 'knock', 'Knock-knock'),
        rule(6, 'observ', 'Observational'),
        rule(1, 'oneliner', 'One-liner'),
        rule(2, 'setup', 'Setup → Punchline'),
        rule(4, 'story', 'Story'),
        rule(8, 'video', 'Video'),
      ],
      isLoading: false,
      isError: false,
    })

    const Wrapper = makeWrapper()
    render(<FormatPickerPage />, { wrapper: Wrapper })

    const tiles = screen.getAllByRole('button').filter((b) => b.getAttribute('tabindex') === '0')
    const names = tiles.map((t) => t.querySelector('div > div > div')?.textContent)
    expect(names).toEqual([
      'One-liner',
      'Setup → Punchline',
      'Knock-knock',
      'Story',
      'Observational',
      'Anti-joke',
      'Image',
      'Video',
      'Audio',
    ])
  })

  it('puts One-liner first in the error fallback too', () => {
    mockUseFormats.mockReturnValue({ data: undefined, isLoading: false, isError: true })
    const Wrapper = makeWrapper()
    render(<FormatPickerPage />, { wrapper: Wrapper })
    const tiles = screen.getAllByRole('button').filter((b) => b.getAttribute('tabindex') === '0')
    expect(tiles[0]).toHaveTextContent('One-liner')
  })
})
