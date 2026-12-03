import type { ReactNode } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/features/trending', () => ({
  useTrendingJokes: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useTrendingTags: () => ({ data: [] }),
  useRisingTopics: () => ({ data: [] }),
  useTopJokesters: () => ({ data: [] }),
  usePopularThemes: () => ({ data: [] }),
}))

import { TrendingPage } from './TrendingPage'

// A11Y-014 (r1a v2): /trending had no h1; its first heading was an h2.
describe('TrendingPage headings', () => {
  it('has exactly one h1, the page title, and its sections start at h2', () => {
    render(
      <HelmetProvider>
        <MemoryRouter>
          <TrendingPage />
        </MemoryRouter>
      </HelmetProvider>,
    )
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toBe("What's hitting hard.")
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0)
  })
})
