import { describe, it, expect } from 'vitest'
import {
  AGE_RATING_DISPLAY,
  PICKER_AGE_RATINGS,
  RETIRED_CONTEXT_TAGS,
  RETIRED_TONES,
  ageRatingLabel,
} from './taxonomy'

describe('taxonomy display overrides (D-08, D-09)', () => {
  it('retires the kid-safe tone and the puns theme', () => {
    expect(RETIRED_TONES).toEqual(['kid-safe'])
    expect(RETIRED_CONTEXT_TAGS).toEqual(['puns'])
  })

  it('offers three picker bands in order', () => {
    expect(PICKER_AGE_RATINGS).toEqual(['family-friendly', 'teen', 'adult'])
  })

  it('maps each pair of equivalent ratings to one band', () => {
    expect(AGE_RATING_DISPLAY['kid-safe']).toEqual(AGE_RATING_DISPLAY['family-friendly'])
    expect(AGE_RATING_DISPLAY.mature).toEqual(AGE_RATING_DISPLAY.adult)
    expect(AGE_RATING_DISPLAY['family-friendly'].description).toBe('Clean. Fine to read aloud anywhere.')
    expect(AGE_RATING_DISPLAY.teen.description).toBe('Mild innuendo or sharper edges. Nothing explicit.')
    expect(AGE_RATING_DISPLAY.adult.description).toMatch(/^Explicit language, sexual or dark themes\./)
  })

  it('gives every picker band a distinct label and description', () => {
    const shown = PICKER_AGE_RATINGS.map((slug) => AGE_RATING_DISPLAY[slug])
    expect(new Set(shown.map((d) => d.label)).size).toBe(3)
    expect(new Set(shown.map((d) => d.description)).size).toBe(3)
  })

  it('ageRatingLabel returns band labels', () => {
    expect(ageRatingLabel('kid-safe')).toBe('Everyone')
    expect(ageRatingLabel('family-friendly')).toBe('Everyone')
    expect(ageRatingLabel('teen')).toBe('Teens 13+')
    expect(ageRatingLabel('adult')).toBe('Adults 18+')
    expect(ageRatingLabel('mature')).toBe('Adults 18+')
  })

  it('ageRatingLabel falls back for unknown or empty slugs', () => {
    expect(ageRatingLabel('unknown', 'Server name')).toBe('Server name')
    expect(ageRatingLabel('unknown')).toBe('unknown')
    expect(ageRatingLabel(null)).toBe('')
    expect(ageRatingLabel(undefined)).toBe('')
  })
})
