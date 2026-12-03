import type { ReactElement } from 'react'
import { render as rtlRender, screen, fireEvent } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi } from 'vitest'
import { DraftCard } from './DraftCard'
import { createKeys } from '@/features/create'
import type { ContentDraft, Taxon } from '@/features/create'

// The card resolves tag slugs through the cached taxonomy. Seed the cache so
// no request is made (staleTime is an hour, so seeded data is never refetched).
const THEMES: Taxon[] = [
  { id: 1, slug: 'tech', name: 'Tech' },
  { id: 2, slug: 'puns', name: 'Puns' },
  { id: 3, slug: 'office-life', name: 'Office life' },
]
const TONES: Taxon[] = [
  { id: 1, slug: 'programming', name: 'Programming' },
  { id: 2, slug: 'puns', name: 'Puns' },
]

function render(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(createKeys.taxonomy.themes, THEMES)
  qc.setQueryData(createKeys.taxonomy.tones, TONES)
  return rtlRender(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

const baseDraft: ContentDraft = {
  id: 1,
  format: 'oneliner',
  text: 'A funny one-liner joke.',
  setup: '',
  punchline: '',
  lines: null,
  status: 'draft',
  themes: ['tech'],
  categories: ['programming'],
  cultures: [],
  ageRating: null,
  language: 'en',
  source: 'original',
  lastEditedAt: '2026-05-23T10:00:00Z',
  rejectionReason: '',
  likes: null,
  stats: null,
  media: [],
}

describe('DraftCard', () => {
  it('shows excerpt from text field for oneliner format', () => {
    render(<DraftCard draft={baseDraft} onClick={vi.fn()} />)
    expect(screen.getByText(/funny one-liner/i)).toBeInTheDocument()
  })

  it('shows excerpt from setup field for setup format', () => {
    const setupDraft: ContentDraft = {
      ...baseDraft,
      format: 'setup',
      text: '',
      setup: 'Why did the chicken?',
      punchline: 'To get to the other side.',
    }
    render(<DraftCard draft={setupDraft} onClick={vi.fn()} />)
    expect(screen.getByText(/Why did the chicken/i)).toBeInTheDocument()
  })

  it('shows status badge', () => {
    render(<DraftCard draft={baseDraft} onClick={vi.fn()} />)
    expect(screen.getByLabelText('Status: draft')).toBeInTheDocument()
  })

  it('shows a pending status badge for pending draft', () => {
    const pending: ContentDraft = { ...baseDraft, status: 'pending' }
    render(<DraftCard draft={pending} onClick={vi.fn()} />)
    expect(screen.getByLabelText('Status: pending')).toBeInTheDocument()
  })

  it('fires onClick when Enter is pressed on the card (keyboard activation)', () => {
    const onClick = vi.fn()
    render(<DraftCard draft={baseDraft} onClick={onClick} />)
    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' })
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows a "Removed" badge for a published joke that was taken down (UXC-004)', () => {
    const removed: ContentDraft = {
      ...baseDraft,
      status: 'published',
      publishedJokeId: 11479,
      isRemoved: true,
      removedAt: '2026-12-02T10:00:00Z',
      removalReason: 'harassment',
      appealDeadline: '2026-12-16T10:00:00Z',
    }
    render(<DraftCard draft={removed} onClick={vi.fn()} />)
    expect(screen.getByLabelText('Status: removed')).toHaveTextContent('Removed')
    expect(screen.queryByText('Published')).not.toBeInTheDocument()
  })

  it('a live published joke still shows "Published"', () => {
    const live: ContentDraft = { ...baseDraft, status: 'published', publishedJokeId: 7, isRemoved: false }
    render(<DraftCard draft={live} onClick={vi.fn()} />)
    expect(screen.getByLabelText('Status: published')).toHaveTextContent('Published')
  })

  it('shows "Untitled <format>" for an empty draft (UXC-013)', () => {
    const empty: ContentDraft = { ...baseDraft, text: '', setup: '', lines: null, themes: [], categories: [] }
    render(<DraftCard draft={empty} onClick={vi.fn()} />)
    expect(screen.getByText('Untitled one-liner')).toBeInTheDocument()
  })

  it('treats a whitespace-only draft as untitled and names its format', () => {
    const blankKnock: ContentDraft = { ...baseDraft, format: 'knock', text: '   ', lines: ['', '  '] }
    render(<DraftCard draft={blankKnock} onClick={vi.fn()} />)
    expect(screen.getByText('Untitled knock-knock')).toBeInTheDocument()
  })

  it('uses the first knock-knock line as the excerpt', () => {
    const knock: ContentDraft = { ...baseDraft, format: 'knock', text: '', lines: ['Knock knock.', "Who's there?"] }
    render(<DraftCard draft={knock} onClick={vi.fn()} />)
    expect(screen.getByText('Knock knock.')).toBeInTheDocument()
  })

  it('lets a long unbroken excerpt wrap instead of widening the page (QA-019)', () => {
    const long: ContentDraft = { ...baseDraft, text: 'a'.repeat(5000) }
    render(<DraftCard draft={long} onClick={vi.fn()} />)
    const excerpt = screen.getByText(/^a+…$/)
    expect(excerpt).toHaveStyle({ overflowWrap: 'anywhere' })
    expect(excerpt.textContent).toHaveLength(101)
  })

  it('does not suppress the focus indicator (A11Y-004)', () => {
    render(<DraftCard draft={baseDraft} onClick={vi.fn()} />)
    const card = screen.getByRole('button')
    expect(card.style.outline).toBe('')
    expect(card.style.outlineStyle).not.toBe('none')
  })

  it('shows taxonomy names instead of slugs and drops duplicates (VIS-017)', () => {
    const tagged: ContentDraft = { ...baseDraft, themes: ['puns', 'office-life'], categories: ['Puns'] }
    render(<DraftCard draft={tagged} onClick={vi.fn()} />)
    expect(screen.getByText('Puns')).toBeInTheDocument()
    expect(screen.getByText('Office life')).toBeInTheDocument()
    expect(screen.queryByText('puns')).not.toBeInTheDocument()
    expect(screen.queryByText('office-life')).not.toBeInTheDocument()
    expect(screen.getAllByText('Puns')).toHaveLength(1)
  })

  it('Space activates the card without scrolling the page', () => {
    const onClick = vi.fn()
    render(<DraftCard draft={baseDraft} onClick={onClick} />)
    const notPrevented = fireEvent.keyDown(screen.getByRole('button'), { key: ' ' })
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(notPrevented).toBe(false)
  })
})
