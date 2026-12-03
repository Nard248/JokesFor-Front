import type { AgeRating } from '../types'
import { RadioGroup, type RadioOption } from '@/components/ui/radio-group'
import { AGE_RATING_DISPLAY, PICKER_AGE_RATINGS } from '@/lib/taxonomy'

/** Stable DOM id of the rating group, so the editor can focus it on a blocked submit. */
export const AGE_RATING_GROUP_ID = 'age-rating-group'

export const AGE_RATING_LEGEND = 'Who is this joke for? (required)'

interface AgeRatingRadioProps {
  /** Age ratings from the server (`/age-ratings/`); only their slugs are trusted. */
  options: AgeRating[]
  /** Current slug, or null when the creator has not chosen yet (nothing is preselected). */
  value: string | null
  onChange: (slug: string) => void
  /** Validation message, e.g. "Choose who this joke is for." */
  error?: string
}

function toOption(rating: AgeRating): RadioOption {
  const display = AGE_RATING_DISPLAY[rating.slug]
  return {
    value: rating.slug,
    label: display?.label ?? rating.name,
    description: display?.description ?? rating.description,
  }
}

/**
 * Explicit age-rating choice (decision D-08): three bands — Everyone,
 * Teens 13+, Adults 18+ — with nothing preselected. A draft whose stored
 * rating is one of the hidden duplicates (kid-safe, mature) also shows that
 * value, last and marked as the current setting, so the radio state never
 * lies about what is saved.
 */
export function AgeRatingRadio({ options, value, onChange, error }: AgeRatingRadioProps) {
  const bySlug = new Map(options.map((opt) => [opt.slug, opt]))

  const radioOptions: RadioOption[] = PICKER_AGE_RATINGS
    .map((slug) => bySlug.get(slug))
    .filter((opt): opt is AgeRating => opt !== undefined)
    .map(toOption)

  if (value && !PICKER_AGE_RATINGS.includes(value)) {
    const current = bySlug.get(value)
    const base = current
      ? toOption(current)
      : { value, label: AGE_RATING_DISPLAY[value]?.label ?? value, description: AGE_RATING_DISPLAY[value]?.description }
    radioOptions.push({ ...base, label: `${base.label} (current setting)` })
  }

  return (
    <RadioGroup
      id={AGE_RATING_GROUP_ID}
      name="age-rating"
      label={AGE_RATING_LEGEND}
      legend={AGE_RATING_LEGEND}
      required
      value={value}
      onChange={onChange}
      options={radioOptions}
      error={error}
    />
  )
}
