import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { TagPicker } from './TagPicker'

// Default desktop; flip to mobile per test.
const mockUseBreakpoint = vi.fn(() => ({ isMobile: false, isTablet: false, isDesktop: true, width: 1280 }))
vi.mock('@/hooks/useBreakpoint', () => ({
  useBreakpoint: () => mockUseBreakpoint(),
  BREAKPOINTS: { mobile: 640, desktop: 1024 },
}))
const setMobile = () =>
  mockUseBreakpoint.mockReturnValue({ isMobile: true, isTablet: false, isDesktop: false, width: 390 })
import type { Taxon } from '@/features/create'

const options: Taxon[] = [
  { id: 1, slug: 'tech', name: 'Technology' },
  { id: 2, slug: 'animals', name: 'Animals' },
  { id: 3, slug: 'food', name: 'Food' },
]

describe('TagPicker', () => {
  it('renders all options initially', () => {
    render(
      <TagPicker label="Themes" options={options} selected={[]} onChange={vi.fn()} />
    )
    expect(screen.getByText('Technology')).toBeInTheDocument()
    expect(screen.getByText('Animals')).toBeInTheDocument()
    expect(screen.getByText('Food')).toBeInTheDocument()
  })

  it('filters options by typed text (case-insensitive)', async () => {
    const user = userEvent.setup()
    render(
      <TagPicker label="Themes" options={options} selected={[]} onChange={vi.fn()} />
    )
    const input = screen.getByRole('textbox')
    await user.type(input, 'tech')
    expect(screen.getByText('Technology')).toBeInTheDocument()
    expect(screen.queryByText('Animals')).not.toBeInTheDocument()
    expect(screen.queryByText('Food')).not.toBeInTheDocument()
  })

  it('calls onChange with added slug when an option is clicked', () => {
    const onChange = vi.fn()
    render(
      <TagPicker label="Themes" options={options} selected={[]} onChange={onChange} />
    )
    fireEvent.click(screen.getByText('Technology'))
    expect(onChange).toHaveBeenCalledWith(['tech'])
  })

  it('calls onChange with removed slug when a selected option chip is clicked', () => {
    const onChange = vi.fn()
    render(
      <TagPicker label="Themes" options={options} selected={['tech']} onChange={onChange} />
    )
    // Click the × remove button on the selected chip
    const removeButton = screen.getByRole('button', { name: /remove technology/i })
    fireEvent.click(removeButton)
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('removes a tag via the chip × button', () => {
    const onChange = vi.fn()
    render(
      <TagPicker label="Themes" options={options} selected={['tech', 'animals']} onChange={onChange} />
    )
    // Find remove button for 'tech' chip
    const removeButtons = screen.getAllByRole('button', { name: /remove technology/i })
    fireEvent.click(removeButtons[0])
    expect(onChange).toHaveBeenCalledWith(['animals'])
  })

  it('shows selected items as chips', () => {
    render(
      <TagPicker label="Themes" options={options} selected={['tech']} onChange={vi.fn()} />
    )
    // Selected chip should appear in the chips area
    const chips = screen.getAllByText('Technology')
    expect(chips.length).toBeGreaterThanOrEqual(1)
  })
})

describe('TagPicker on mobile (MOB-011)', () => {
  beforeEach(() => {
    mockUseBreakpoint.mockReturnValue({ isMobile: false, isTablet: false, isDesktop: true, width: 1280 })
  })

  it('desktop renders an always-open picker (no <details>)', () => {
    const { container } = render(
      <TagPicker label="Themes" options={options} selected={[]} onChange={vi.fn()} />
    )
    expect(container.querySelector('details')).toBeNull()
  })

  it('is collapsed by default when nothing is selected, with an "optional" summary', () => {
    setMobile()
    const { container } = render(
      <TagPicker label="Themes" options={options} selected={[]} onChange={vi.fn()} />
    )
    const details = container.querySelector('details')!
    expect(details).not.toBeNull()
    expect(details.open).toBe(false)
    expect(container.querySelector('summary')).toHaveTextContent('Themes · optional')
    expect(container.querySelector('summary')).not.toHaveTextContent('selected')
  })

  it('starts open and shows the count when something is selected', () => {
    setMobile()
    const { container } = render(
      <TagPicker label="Themes" options={options} selected={['tech', 'food']} onChange={vi.fn()} />
    )
    expect(container.querySelector('details')!.open).toBe(true)
    expect(container.querySelector('summary')).toHaveTextContent('Themes · optional · 2 selected')
  })

  it('opens when the summary is activated and the chips work', async () => {
    setMobile()
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { container } = render(
      <TagPicker label="Themes" options={options} selected={[]} onChange={onChange} />
    )
    await user.click(screen.getByText('Themes'))
    expect(container.querySelector('details')!.open).toBe(true)
    fireEvent.click(screen.getByText('Animals'))
    expect(onChange).toHaveBeenCalledWith(['animals'])
  })

  it('stays open after the last selected tag is removed', () => {
    setMobile()
    const { container, rerender } = render(
      <TagPicker label="Themes" options={options} selected={['tech']} onChange={vi.fn()} />
    )
    fireEvent.click(screen.getByRole('button', { name: /remove technology/i }))
    rerender(<TagPicker label="Themes" options={options} selected={[]} onChange={vi.fn()} />)
    expect(container.querySelector('details')!.open).toBe(true)
  })
})

describe('TagPicker focus (A11Y-004)', () => {
  it('the filter input does not suppress the focus outline', () => {
    render(<TagPicker label="Themes" options={options} selected={[]} onChange={vi.fn()} />)
    expect(screen.getByRole('textbox').style.outline).toBe('')
  })
})

describe('TagPicker — selected chip remove target (WP-11 r1b, rule 3.2)', () => {
  it('the × on a selected chip is at least 24x24', () => {
    render(<TagPicker label="Themes" options={options} selected={['tech']} onChange={vi.fn()} />)
    const remove = screen.getByRole('button', { name: 'Remove Technology' })
    expect(remove).toHaveStyle({ minWidth: '24px', minHeight: '24px' })
  })
})
