import type { FlowJokeFormat, JokePayload } from '@/components/JokeRenderer'

// Re-export the format type from JokeRenderer — single source of truth.
export type { FlowJokeFormat, JokePayload }

/** FormatSlug === FlowJokeFormat from @/components/JokeRenderer */
export type FormatSlug = FlowJokeFormat // 'setup'|'oneliner'|'observ'|'anti'|'knock'|'story'

export const FORMAT_SLUGS = ['oneliner', 'setup', 'knock', 'story', 'anti', 'observ', 'image', 'video', 'audio'] as const

export type SubmissionStatus = 'draft' | 'pending' | 'published' | 'rejected'

/**
 * What the Studio shows for a submission. A takedown leaves the submission at
 * status 'published' and sets `isRemoved`, so 'removed' is derived on the
 * client (see `displayStatus`) and never sent back to the API.
 */
export type SubmissionDisplayStatus = SubmissionStatus | 'removed'

export interface Taxon {
  id: number
  slug: string
  name: string
  description?: string
}

export interface AgeRating extends Taxon {
  min_age?: number
}

export interface Language {
  id: number
  code: string
  name: string
  native_name?: string
}

export interface FormatRule {
  id: number
  slug: FormatSlug
  name: string
  description: string
  required_fields: string[]
  forbidden_fields: string[]
  constraints: {
    min_lines?: number
    max_lines?: number
    max_line_chars?: number
    min_text_words?: number
    /** D-14 text limits, counted in Unicode code points (server: `len(str)`). */
    max_text_chars?: number
    max_setup_chars?: number
    max_punchline_chars?: number
    min_media?: number
    max_media?: number
    media_kind?: string
    max_duration_ms?: number
  }
}

/** The upload `kind` param — mirrors the backend's accepted values. */
export type MediaKind = 'image' | 'video' | 'audio'

/** A single uploaded media attachment (image, video, or audio). */
export interface MediaAssetDTO {
  id: string
  kind: string
  url: string | null
  poster_url: string | null
  width: number | null
  height: number | null
  duration_ms: number | null
  is_gif: boolean
}

export interface PublishedStats {
  saves: number
  reactions: number
  reports: number
}

/**
 * View-model the editor + pages use. JokePayload = {format,text,setup,punchline,lines}.
 * `media` is redeclared here (Omit + override) because ContentDraft's media is the
 * upload-pipeline DTO shape (MediaAssetDTO[], always an array), not JokePayload's
 * render-shape `JokeMediaItem[] | null` — the two are mapped into each other by
 * toJokePayload, never passed through structurally.
 */
export interface ContentDraft extends Omit<JokePayload, 'media'> {
  id: number
  status: SubmissionStatus
  themes: string[]      // slugs (API: context_tags / themes)
  categories: string[]  // slugs (API: tones / categories)
  cultures: string[]    // slugs (API: culture_tags)
  countries?: string[]  // ISO country codes, independently tagged
  ageRating: string | null
  language: string
  source: string
  lastEditedAt: string
  rejectionReason: string
  likes: number | null
  stats?: PublishedStats | null
  media: MediaAssetDTO[]
  /** Id of the live/removed public joke once published; null before that. */
  publishedJokeId?: number | null
  /** True when the published joke was taken down by a moderator. */
  isRemoved?: boolean
  removedAt?: string | null
  /** Statement-of-reasons slug from the takedown notice (a REPORT_REASONS value). */
  removalReason?: string | null
  /** Last moment the takedown can be appealed (removed_at + 14 days). */
  appealDeadline?: string | null
}

/** Display status: 'removed' for a taken-down joke, else the API status. */
export function displayStatus(d: Pick<ContentDraft, 'status' | 'isRemoved'>): SubmissionDisplayStatus {
  return d.isRemoved ? 'removed' : d.status
}

/** DTO shapes from the backend (snake_case). */
export interface ContentDraftDTO {
  id: number
  text: string
  setup: string
  punchline: string
  lines: string[] | null
  format: FormatSlug
  status: SubmissionStatus
  tones: string[]
  categories?: string[]
  context_tags: string[]
  themes?: string[]
  culture_tags: string[]
  countries?: string[]
  age_rating: string | null
  language?: string
  source?: string
  last_edited_at: string
  created_at: string
  likes: number | null
  rejection_reason?: string
  stats?: PublishedStats | null
  media?: MediaAssetDTO[]
  // Additive takedown fields (backend WP-11); absent on older APIs.
  published_joke_id?: number | null
  is_removed?: boolean
  removed_at?: string | null
  removal_reason?: string | null
  appeal_deadline?: string | null
}

export interface CreateDraftBody {
  format: FormatSlug
  age_rating?: string | null
  language?: string
}

export interface PatchDraftBody {
  format?: FormatSlug
  text?: string
  setup?: string
  punchline?: string
  lines?: string[] | null
  tones?: string[]
  context_tags?: string[]
  culture_tags?: string[]
  countries?: string[]
  age_rating?: string | null
  language?: string
  source?: string
  media_asset_ids?: string[]
}
