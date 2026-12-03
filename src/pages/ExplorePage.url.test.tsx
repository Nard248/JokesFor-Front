import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { HelmetProvider } from 'react-helmet-async'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router'
import type { Joke, JokeSearchParams, PaginatedResponse } from '@/lib/api'
import { EMPTY_SELECTION } from '@/features/discovery/selection'
import { useDiscoveryStore } from '@/features/discovery/store'

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))
vi.mock('@/components/FlowJokeCard', () => ({
  FlowJokeCard: ({ joke }: { joke: { id: number | string } }) => <div data-testid="joke-card">joke-{String(joke.id)}</div>,
}))
vi.mock('@/components/flowJokeData', () => ({ jokeToFlowData: (j: unknown) => j }))

const mockUseJokeSearch = vi.fn()
vi.mock('@/features/jokes', () => ({
  useJokeSearch: (params: JokeSearchParams) => mockUseJokeSearch(params),
}))
vi.mock('@/features/create/queries', () => ({
  useFormats: () => ({ data: undefined, isLoading: false, isError: false }),
}))

import { ExplorePage } from './ExplorePage'

function makeJoke(id: number): Joke {
  return { id, text: `joke ${id}`, format: 'oneliner' } as unknown as Joke
}

function page(jokes: Joke[]): PaginatedResponse<Joke> {
  return { count: jokes.length, next: null, previous: null, results: jokes }
}

function Url() {
  const location = useLocation()
  return <output data-testid="url">{location.pathname + location.search}</output>
}

function Back() {
  const navigate = useNavigate()
  return <button type="button" onClick={() => navigate(-1)}>history back</button>
}

function renderAt(entries: string[]) {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <Routes>
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/jokes/:id" element={<p>joke page</p>} />
          <Route path="/" element={<p>home page</p>} />
        </Routes>
        <Url />
        <Back />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

function lastParams(): JokeSearchParams {
  const calls = mockUseJokeSearch.mock.calls
  return calls[calls.length - 1][0] as JokeSearchParams
}

const url = () => new URL(screen.getByTestId('url').textContent ?? '', 'http://x')

beforeEach(() => {
  vi.clearAllMocks()
  useDiscoveryStore.getState().setSelection(EMPTY_SELECTION)
  mockUseJokeSearch.mockReturnValue({ data: page([makeJoke(11)]), isLoading: false, isError: false })
})

describe('ExplorePage — filters live in the URL (QA-010)', () => {
  it('writes a format chip to joke_format in the URL', () => {
    renderAt(['/explore'])
    fireEvent.click(screen.getByRole('button', { name: 'Knock-knock' }))
    expect(url().searchParams.get('joke_format')).toBe('knock')
    expect(lastParams().joke_format).toBe('knock')
    fireEvent.click(screen.getByRole('button', { name: 'Work' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dad' }))
    expect(url().searchParams.get('context_tags')).toBe('work')
    expect(url().searchParams.get('tones')).toBe('dad')
    // Toggling the chip off removes the key entirely.
    fireEvent.click(screen.getByRole('button', { name: 'Knock-knock' }))
    expect(url().searchParams.has('joke_format')).toBe(false)
    expect(lastParams().joke_format).toBeUndefined()
  })

  it('preselects filters from a deep link and sends them to the API', () => {
    renderAt(['/explore?joke_format=knock&context_tags=work&tones=dad,wholesome'])
    expect(screen.getByRole('button', { name: 'Knock-knock' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Work' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Dad' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Wholesome' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'One-liner' })).toHaveAttribute('aria-pressed', 'false')
    const p = lastParams()
    expect(p.joke_format).toBe('knock')
    expect(p.context_tags).toBe('work')
    expect(p.tones).toBe('dad,wholesome')
    expect(p.page).toBe(1)
  })

  it('replaces the history entry, so Back from a joke returns to the filtered list', () => {
    renderAt(['/', '/explore'])
    fireEvent.click(screen.getByRole('button', { name: 'Knock-knock' }))
    fireEvent.click(screen.getByText('joke-11'))
    expect(screen.getByText('joke page')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'history back' }))
    expect(url().pathname).toBe('/explore')
    expect(url().searchParams.get('joke_format')).toBe('knock')
    expect(screen.getByRole('button', { name: 'Knock-knock' })).toHaveAttribute('aria-pressed', 'true')
    expect(lastParams().joke_format).toBe('knock')

    // Chip toggles did not stack history entries: one more Back leaves Explore.
    fireEvent.click(screen.getByRole('button', { name: 'history back' }))
    expect(screen.getByText('home page')).toBeInTheDocument()
  })
})

describe('ExplorePage — deep links only apply values the chips offer (WP-12 r1b, D-09)', () => {
  it('ignores unknown, stale and hidden slugs: not sent, not counted, no raw pill', () => {
    renderAt(['/explore?joke_format=bogus,one-liner,setup&context_tags=puns,work&tones=kid-safe,dad'])
    const params = lastParams()
    expect(params.joke_format).toBe('setup')
    expect(params.context_tags).toBe('work')
    expect(params.tones).toBe('dad')
    expect(screen.getByTestId('shell')).not.toHaveTextContent(/bogus|one-liner|kid-safe/)
    expect(screen.queryByRole('button', { name: /^puns/i, pressed: true })).toBeNull()
  })

  it('a hidden category alone gives the unfiltered list', () => {
    renderAt(['/explore?tones=kid-safe'])
    expect(lastParams().tones).toBeUndefined()
  })
})
