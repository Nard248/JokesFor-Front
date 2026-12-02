import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { DraftCard } from './DraftCard'
import type { ContentDraft } from '@/features/create'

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
})
