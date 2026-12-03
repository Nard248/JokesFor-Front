import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { AgeRatingRadio, AGE_RATING_GROUP_ID } from './AgeRatingRadio'
import type { AgeRating } from '@/features/create'

// The real /age-ratings/ payload (server order, server names).
const options: AgeRating[] = [
  { id: 2, slug: 'family-friendly', name: 'Family-friendly', description: 'Group-chat safe; no edge.', min_age: 0 },
  { id: 1, slug: 'kid-safe', name: 'Kid-safe', description: 'Safe for children of any age.', min_age: 0 },
  { id: 3, slug: 'teen', name: 'Teen', description: 'Some innuendo or sharper edges.', min_age: 13 },
  { id: 4, slug: 'adult', name: 'Adult', description: 'Adult-only humor.', min_age: 18 },
  { id: 5, slug: 'mature', name: 'Mature', description: 'Heavy themes; reserved for darker categories.', min_age: 18 },
]

const LEGEND = 'Who is this joke for? (required)'

describe('AgeRatingRadio', () => {
  it('renders three bands: Everyone, Teens 13+, Adults 18+', () => {
    render(<AgeRatingRadio options={options} value={null} onChange={vi.fn()} />)
    const radios = screen.getAllByRole('radio')
    expect(radios).toHaveLength(3)
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(['family-friendly', 'teen', 'adult'])
    expect(screen.getByText('Everyone')).toBeInTheDocument()
    expect(screen.getByText('Teens 13+')).toBeInTheDocument()
    expect(screen.getByText('Adults 18+')).toBeInTheDocument()
    // The hidden duplicates are not offered.
    expect(screen.queryByText('Kid-safe')).not.toBeInTheDocument()
    expect(screen.queryByText('Mature')).not.toBeInTheDocument()
  })

  it('shows a distinct description for every option', () => {
    render(<AgeRatingRadio options={options} value={null} onChange={vi.fn()} />)
    expect(screen.getByText('Clean. Fine to read aloud anywhere.')).toBeInTheDocument()
    expect(screen.getByText('Mild innuendo or sharper edges. Nothing explicit.')).toBeInTheDocument()
    expect(screen.getByText(/^Explicit language, sexual or dark themes\./)).toBeInTheDocument()
    expect(screen.queryByText(/Minimum age/)).not.toBeInTheDocument()
  })

  it('names the group with a visible "required" legend while nothing is checked', () => {
    render(<AgeRatingRadio options={options} value={null} onChange={vi.fn()} />)
    const group = screen.getByRole('radiogroup', { name: LEGEND })
    expect(group).toHaveAttribute('aria-required', 'true')
    expect(group).toHaveAttribute('id', AGE_RATING_GROUP_ID)
    expect(screen.getByText(LEGEND).tagName).toBe('LEGEND')
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked()
  })

  it('calls onChange with the slug when a band is chosen', () => {
    const onChange = vi.fn()
    render(<AgeRatingRadio options={options} value={null} onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: /teens 13\+/i }))
    expect(onChange).toHaveBeenCalledWith('teen')
  })

  it('checks the radio whose value matches the current value', () => {
    render(<AgeRatingRadio options={options} value="adult" onChange={vi.fn()} />)
    expect(screen.getByRole('radio', { name: /adults 18\+/i })).toBeChecked()
  })

  it('also shows a hidden current value (mature) as a fourth, checked option', () => {
    render(<AgeRatingRadio options={options} value="mature" onChange={vi.fn()} />)
    const radios = screen.getAllByRole('radio') as HTMLInputElement[]
    expect(radios).toHaveLength(4)
    expect(radios[3].value).toBe('mature')
    expect(radios[3]).toBeChecked()
    expect(screen.getByText('Adults 18+ (current setting)')).toBeInTheDocument()
  })

  it('also shows a hidden current value (kid-safe)', () => {
    render(<AgeRatingRadio options={options} value="kid-safe" onChange={vi.fn()} />)
    expect(screen.getAllByRole('radio')).toHaveLength(4)
    expect(screen.getByRole('radio', { name: /everyone \(current setting\)/i })).toBeChecked()
  })

  it('shows the error, linked to the group and announced', () => {
    render(
      <AgeRatingRadio options={options} value={null} onChange={vi.fn()} error="Choose who this joke is for." />,
    )
    const group = screen.getByRole('radiogroup', { name: LEGEND })
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Choose who this joke is for.')
    expect(group).toHaveAttribute('aria-invalid', 'true')
    expect(group.getAttribute('aria-describedby')).toBe(alert.id)
  })

  it('the group can be focused by id (blocked submit)', () => {
    render(<AgeRatingRadio options={options} value={null} onChange={vi.fn()} />)
    const group = document.getElementById(AGE_RATING_GROUP_ID)!
    group.focus()
    expect(group).toHaveFocus()
  })
})
