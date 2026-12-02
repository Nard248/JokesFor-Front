/**
 * Display-layer taxonomy overrides (decisions D-08 and D-09, 2026-12-03).
 *
 * The server taxonomy has name collisions that a data migration will fix
 * later (deferred: `jokes/00xx_taxonomy_consolidation`):
 *   - "Puns" is both a context tag (theme) and a tone (category).
 *   - "Kid-safe" is both a tone (category) and an age rating.
 *   - Two pairs of age ratings behave identically, because serving only
 *     distinguishes `min_age >= 18` (kid-safe/family-friendly, adult/mature).
 *
 * Until then the web hides the retired taxa and shows age ratings as three
 * bands named by minimum age. Slugs, the API and the tier derivation
 * (`serving.content_tier_for_age_rating`) are unchanged: this module only
 * changes labels. Delete the overrides once the migration lands.
 */

/** Tone (category) slugs hidden in pickers, filters and chips. */
export const RETIRED_TONES: readonly string[] = ['kid-safe']

/** Context-tag (theme) slugs hidden in pickers, filters and chips. */
export const RETIRED_CONTEXT_TAGS: readonly string[] = ['puns']

export interface AgeRatingDisplay {
  /** Band label, named by minimum age. */
  label: string
  /** One plain sentence telling a creator what belongs in the band. */
  description: string
}

const EVERYONE: AgeRatingDisplay = {
  label: 'Everyone',
  description: 'Clean. Fine to read aloud anywhere.',
}
const TEENS: AgeRatingDisplay = {
  label: 'Teens 13+',
  description: 'Mild innuendo or sharper edges. Nothing explicit.',
}
const ADULTS: AgeRatingDisplay = {
  label: 'Adults 18+',
  description:
    'Explicit language, sexual or dark themes. Shown only to signed-in adults who turn on mature jokes, never recommended.',
}

/** Age-rating slug → display band. Both slugs of a pair map to one band. */
export const AGE_RATING_DISPLAY: Readonly<Record<string, AgeRatingDisplay>> = {
  'kid-safe': EVERYONE,
  'family-friendly': EVERYONE,
  teen: TEENS,
  adult: ADULTS,
  mature: ADULTS,
}

/**
 * The age-rating slugs a creator can pick, in display order. `kid-safe` and
 * `mature` are hidden: they duplicate `family-friendly` and `adult`.
 */
export const PICKER_AGE_RATINGS: readonly string[] = ['family-friendly', 'teen', 'adult']

/**
 * Display label for an age-rating slug ("Everyone", "Teens 13+",
 * "Adults 18+"). Unknown slugs fall back to `fallback` (e.g. the server
 * name), then to the slug itself; null/empty gives ''.
 */
export function ageRatingLabel(slug: string | null | undefined, fallback?: string): string {
  if (!slug) return ''
  return AGE_RATING_DISPLAY[slug]?.label ?? fallback ?? slug
}
