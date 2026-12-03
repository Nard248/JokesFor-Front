import type { JokePayload } from '@/components/JokeRenderer'
import type { FormatRule } from './types'

/**
 * Returns true if a value is considered blank:
 *   - null or undefined
 *   - a string that is empty or whitespace-only
 *   - an array that is null/undefined (a non-array is never "blank" here)
 */
export function isBlank(v: unknown): boolean {
  if (v === null || v === undefined) return true
  if (typeof v === 'string') return v.trim() === ''
  return false
}

/** Length in Unicode code points, matching the server's Python `len()`. */
export function codePointLength(value: string): number {
  return Array.from(value).length
}

/** Shown when the creator has not chosen an age rating (decision D-08). */
export const AGE_RATING_REQUIRED_MESSAGE = 'Choose who this joke is for.'

/** Plain-language "this is missing" message for each required payload field. */
const REQUIRED_MESSAGES: Record<string, string> = {
  text: 'Write your joke first.',
  setup: 'Write the setup.',
  punchline: 'Add the punchline.',
  media: 'Add a file.',
}

/** How a payload field is named in a sentence ("Remove the setup."). */
const FIELD_NOUNS: Record<string, string> = {
  text: 'the joke text',
  setup: 'the setup',
  punchline: 'the punchline',
  lines: 'the lines',
  media: 'the files',
}

function requiredMessage(field: string, rule: FormatRule): string {
  if (field === 'lines') {
    const min = rule.constraints.min_lines ?? 1
    return min === 1 ? 'Add at least 1 line.' : `Add at least ${min} lines.`
  }
  return REQUIRED_MESSAGES[field] ?? `Add ${FIELD_NOUNS[field] ?? field}.`
}

function forbiddenMessage(field: string): string {
  return `This format doesn't use ${FIELD_NOUNS[field] ?? field}. Remove it to submit.`
}

/** Editor fields that live outside the JokePayload but are still validated. */
export interface DraftMeta {
  /**
   * Chosen age-rating slug. Pass the key (even as null) to require a choice;
   * omit it to skip the check.
   */
  ageRating?: string | null
}

/**
 * Validates a JokePayload against a FormatRule.
 *
 * Returns a map of `{ fieldName: errorMessage }` in plain language that tells
 * the writer what to do ("Write the setup.", "Add at least 4 lines.").
 * An empty object means the payload is valid.
 *
 * Rules applied in order:
 *   1. required_fields — any blank field → error
 *   2. forbidden_fields — any non-blank field → error
 *   3. constraints:
 *      - min_lines / max_lines — checked against lines.length
 *      - max_line_chars — checked per individual line
 *      - min_text_words — word count of text
 *      - max_text_chars / max_setup_chars / max_punchline_chars — length in
 *        code points, the way the server counts (an emoji or Armenian letter is 1)
 *   4. meta (optional) — `ageRating` null/empty → error on `ageRating`
 */
export function validate(payload: JokePayload, rule: FormatRule, meta?: DraftMeta): Record<string, string> {
  const errors: Record<string, string> = {}

  // 1. Required fields
  for (const field of rule.required_fields) {
    const value = (payload as unknown as Record<string, unknown>)[field]

    if (field === 'lines') {
      // lines is an array; it's blank when null/undefined or empty
      if (!value || (Array.isArray(value) && (value as unknown[]).length === 0)) {
        errors[field] = requiredMessage(field, rule)
      }
    } else if (field === 'media') {
      if (!payload.media || payload.media.length === 0) {
        errors[field] = requiredMessage(field, rule)
      }
      continue
    } else {
      if (isBlank(value)) {
        errors[field] = requiredMessage(field, rule)
      }
    }
  }

  // 2. Forbidden fields
  for (const field of rule.forbidden_fields) {
    const value = (payload as unknown as Record<string, unknown>)[field]

    if (field === 'lines') {
      if (value && Array.isArray(value) && (value as unknown[]).length > 0) {
        errors[field] = forbiddenMessage(field)
      }
    } else {
      if (!isBlank(value)) {
        errors[field] = forbiddenMessage(field)
      }
    }
  }

  // 3. Constraints
  const { min_lines, max_lines, max_line_chars, min_text_words } = rule.constraints

  // knock-style: line count + per-line length
  if (!errors['lines'] && (min_lines !== undefined || max_lines !== undefined || max_line_chars !== undefined)) {
    const lines = Array.isArray(payload.lines) ? payload.lines : []
    // An empty line is not a line of the joke: the knock-knock editor seeds
    // two blank lines, which made a 2-line draft count as 4 and pass.
    const written = lines.filter((l) => typeof l === 'string' && l.trim() !== '').length

    if (min_lines !== undefined && written < min_lines) {
      errors['lines'] = `Add at least ${min_lines} lines.`
    } else if (max_lines !== undefined && lines.length > max_lines) {
      errors['lines'] = `Use ${max_lines} lines or fewer.`
    } else if (max_line_chars !== undefined) {
      const tooLong = lines.some((l) => l.length > max_line_chars!)
      if (tooLong) {
        errors['lines'] = `Keep each line to ${max_line_chars} characters or fewer.`
      }
    }
  }

  // story-style: word count on text
  if (!errors['text'] && min_text_words !== undefined) {
    const text = typeof payload.text === 'string' ? payload.text : ''
    const wordCount = text.trim() === '' ? 0 : text.trim().split(/\s+/).length
    if (wordCount < min_text_words) {
      errors['text'] = `Write at least ${min_text_words} words (you have ${wordCount}).`
    }
  }

  // length caps (D-14): the server rejects these at submit, so say so first
  const caps: Array<[keyof JokePayload, number | undefined]> = [
    ['text', rule.constraints.max_text_chars],
    ['setup', rule.constraints.max_setup_chars],
    ['punchline', rule.constraints.max_punchline_chars],
  ]
  for (const [field, max] of caps) {
    const value = (payload as unknown as Record<string, unknown>)[field]
    if (max === undefined || errors[field] || typeof value !== 'string') continue
    const length = codePointLength(value)
    if (length > max) {
      errors[field] = `Keep ${FIELD_NOUNS[field] ?? field} to ${max.toLocaleString('en-US')} characters or fewer (now ${length.toLocaleString('en-US')}).`
    }
  }

  // media-style (image/video/audio): cap the number of attachments
  if (rule.constraints.max_media != null && payload.media && payload.media.length > rule.constraints.max_media) {
    const max = rule.constraints.max_media
    errors.media = `Attach up to ${max} ${max === 1 ? 'file' : 'files'}. Remove the extra ones.`
  }

  // 4. Editor meta: an explicit age-rating choice is required (D-08).
  if (meta && 'ageRating' in meta && isBlank(meta.ageRating)) {
    errors.ageRating = AGE_RATING_REQUIRED_MESSAGE
  }

  return errors
}
