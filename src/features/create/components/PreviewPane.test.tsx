import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { PreviewPane } from './PreviewPane'
import type { JokePayload } from '@/features/create'

describe('PreviewPane', () => {
  it('renders the "How readers will see it" header', () => {
    const payload: JokePayload = {
      format: 'oneliner',
      text: 'A funny joke text.',
      setup: '',
      punchline: '',
      lines: null,
      media: null,
    }
    render(<PreviewPane payload={payload} />)
    expect(screen.getByText(/how readers will see it/i)).toBeInTheDocument()
  })

  it('renders oneliner text content via JokeRenderer', () => {
    const payload: JokePayload = {
      format: 'oneliner',
      text: 'My unique test joke text here.',
      setup: '',
      punchline: '',
      lines: null,
      media: null,
    }
    render(<PreviewPane payload={payload} />)
    expect(screen.getByText('My unique test joke text here.')).toBeInTheDocument()
  })

  it('renders setup and punchline text for setup format', () => {
    const payload: JokePayload = {
      format: 'setup',
      text: '',
      setup: 'Why did the chicken?',
      punchline: 'Because it could.',
      lines: null,
      media: null,
    }
    render(<PreviewPane payload={payload} />)
    expect(screen.getByText('Why did the chicken?')).toBeInTheDocument()
    expect(screen.getByText('Because it could.')).toBeInTheDocument()
  })
})

describe('PreviewPane knock-knock seed (WP-24 r1b)', () => {
  it('shows no empty bubbles for the seeded lines that are not written yet', () => {
    const payload: JokePayload = {
      format: 'knock',
      text: '',
      setup: '',
      punchline: '',
      lines: ['Knock, knock.', "Who's there?", '', ''],
      media: null,
    }
    const { container } = render(<PreviewPane payload={payload} />)
    expect(screen.getByText('Knock, knock.')).toBeDefined()
    expect(screen.getByText("Who's there?")).toBeDefined()
    const bubbles = Array.from(container.querySelectorAll('div')).filter(
      (el) => el.children.length === 0 && el.textContent === '' && el.getAttribute('style')?.includes('border-radius: 13px'),
    )
    expect(bubbles).toHaveLength(0)
  })
})

describe('PreviewPane card surface (WP-20 r1b anti-joke contrast)', () => {
  it('draws the Anti-joke on its dark card so its white text is readable', () => {
    const payload: JokePayload = {
      format: 'anti',
      text: '',
      setup: 'A man walks into a bar.',
      punchline: 'He orders a drink.',
      lines: null,
      media: null,
    }
    render(<PreviewPane payload={payload} />)
    expect(screen.getByTestId('preview-card')).toHaveStyle({ background: '#1A1A1A' })
    expect(screen.getByText('He orders a drink.')).toHaveStyle({ color: '#fff' })
  })

  it('keeps light-card formats on their light surface', () => {
    const payload: JokePayload = { format: 'setup', text: '', setup: 'Why?', punchline: 'Because.', lines: null, media: null }
    render(<PreviewPane payload={payload} />)
    expect(screen.getByTestId('preview-card')).toHaveStyle({ background: '#FFFFFF' })
  })
})
