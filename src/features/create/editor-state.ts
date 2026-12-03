import type { ContentDraft, FormatSlug, MediaAssetDTO, Taxon } from './types'
import type { JokePayload } from '@/components/JokeRenderer'

/** The user-editable view-model (ContentDraft minus server-owned fields). */
export interface EditorDraft {
  format: FormatSlug
  text: string
  setup: string
  punchline: string
  lines: string[] | null
  themes: string[]
  categories: string[]
  cultures: string[]
  countries?: string[]
  ageRating: string | null
  language: string
  source: string
  media: MediaAssetDTO[]
}

export type EditorAction =
  | { type: 'hydrate'; draft: EditorDraft }
  | { type: 'setField'; field: 'text' | 'setup' | 'punchline'; value: string }
  | { type: 'setLines'; lines: string[] }
  | { type: 'setTags'; field: 'themes' | 'categories' | 'cultures' | 'countries'; value: string[] }
  | { type: 'setMeta'; field: 'ageRating' | 'language' | 'source'; value: string | null }
  | { type: 'changeFormat'; format: FormatSlug }
  | { type: 'setMedia'; media: MediaAssetDTO[] }

/**
 * Format groups for changeFormat compatibility rules (product spec §7.7):
 *   text-group:    oneliner, observ, story — share `text`
 *   sp-group:      setup, anti            — share `setup` + `punchline`
 *   knock-group:   knock                  — uses `lines`
 *   media-group:   image, video, audio    — uses `media` (caption maps to `setup`)
 *
 * Within the same group: keep shared fields.
 * Across groups: clear the fields that don't belong to the new group. The
 * media-group is a special case: it shares `setup` with the sp-group (the
 * ImageEditor's caption field is the same `setup` field), so a media↔sp
 * crossing preserves `setup` while still clearing `media`/`lines` as usual.
 */
type FormatGroup = 'text' | 'sp' | 'knock' | 'media'

function groupOf(fmt: FormatSlug): FormatGroup {
  if (fmt === 'knock') return 'knock'
  if (fmt === 'setup' || fmt === 'anti') return 'sp'
  if (fmt === 'image' || fmt === 'video' || fmt === 'audio') return 'media'
  return 'text' // oneliner | observ | story
}

/**
 * A new knock-knock draft opens on the four required lines with the fixed
 * opener already written, so the creator types only the two lines that make
 * the joke instead of pressing "+ Add line" four times (UXC-015). Seeded text
 * alone never creates a server draft: useAutosave creates one only on the
 * first dispatched change.
 */
export const KNOCK_SEED_LINES: readonly string[] = ['Knock, knock.', "Who's there?", '', '']

/**
 * True when `lines` holds something the creator wrote: a non-blank line that
 * is not the seeded opener in its seeded position. Autosave uses this so that
 * opening a new knock-knock editor (or picking a tag before writing) does not
 * create a server draft made only of "Knock, knock. / Who's there?".
 */
export function hasAuthoredLines(lines: readonly string[] | null | undefined): boolean {
  if (!lines) return false
  return lines.some((line, i) => line.trim() !== '' && line !== KNOCK_SEED_LINES[i])
}

/**
 * Creates a blank EditorDraft for the given format.
 * - All string fields are ''.
 * - tags/arrays are [].
 * - ageRating is null.
 * - language defaults to 'en', source to 'original'.
 * - lines: KNOCK_SEED_LINES for knock, null for everything else.
 *
 * Only NEW drafts come through here: an existing draft is hydrated from the
 * server (EditorPage → useAutosave `initial`), so its lines are never re-seeded.
 */
export function emptyEditorDraft(format: FormatSlug): EditorDraft {
  return {
    format,
    text: '',
    setup: '',
    punchline: '',
    lines: format === 'knock' ? [...KNOCK_SEED_LINES] : null,
    themes: [],
    categories: [],
    cultures: [],
    ageRating: null,
    language: 'en',
    source: 'original',
    media: [],
  }
}

/**
 * Maps saved category values (slugs or display names) to catalogue slugs.
 * Values the catalogue does not know are dropped: the API would refuse them
 * and the picker could not show or remove them. An empty catalogue (not
 * loaded) leaves the values untouched.
 */
export function categorySlugs(values: readonly string[], catalog: readonly Taxon[]): string[] {
  if (catalog.length === 0) return [...values]
  const out: string[] = []
  for (const value of values) {
    const key = value.trim().toLowerCase()
    const match = catalog.find((t) => t.slug === value) ?? catalog.find((t) => t.name.trim().toLowerCase() === key)
    if (match && !out.includes(match.slug)) out.push(match.slug)
  }
  return out
}

/**
 * Seeds the editor from a saved draft.
 *
 * The server keeps a denormalised `text` on every submission ("setup
 * punchline", the knock lines joined, the media caption). Only the text-group
 * formats (one-liner, observational, story) edit `text`; every other format
 * lists it as forbidden. Carrying the server copy into the editor made a
 * reopened setup/knock/media draft fail validation on a field the creator
 * cannot see or clear, so Submit stayed unusable (r1b WP-20 regression).
 *
 * The draft API reads categories back as display names ("Puns") but only
 * accepts slugs ("puns"). Pass the category catalogue to turn them back into
 * slugs; otherwise every PATCH of a reopened draft with a category answered
 * 400 "Object with slug=Puns does not exist." and the chip showed unselected.
 */
export function editorDraftFromSaved(d: ContentDraft, categoryCatalog: readonly Taxon[] = []): EditorDraft {
  return {
    format: d.format,
    text: groupOf(d.format) === 'text' ? d.text : '',
    setup: d.setup,
    punchline: d.punchline,
    lines: d.lines,
    themes: d.themes,
    categories: categorySlugs(d.categories, categoryCatalog),
    cultures: d.cultures,
    countries: d.countries ?? [],
    ageRating: d.ageRating,
    language: d.language,
    source: d.source,
    media: d.media,
  }
}

/**
 * Extracts the render-relevant fields from an EditorDraft into a JokePayload.
 * `media` is mapped from MediaAssetDTO (upload-pipeline shape) to JokeMediaItem
 * (render shape) — null when there are no attachments, matching the "absent
 * for text-only formats" contract JokeRenderer/PreviewPane expect.
 *
 * Each item's `kind` passes through the asset's real kind (image/video/audio)
 * rather than being hardcoded — PreviewPane renders the live draft through
 * JokeRenderer, and a video/audio draft hardcoded to kind:'image' would render
 * the wrong branch (a broken <img> instead of <video>/<audio>). poster_url,
 * duration_ms, and is_gif pass through too — the video/audio renderer branches
 * need them for the poster frame, duration chip, and GIF-autoplay decision.
 */
export function toJokePayload(d: EditorDraft): JokePayload {
  return {
    format: d.format,
    text: d.text,
    setup: d.setup,
    punchline: d.punchline,
    lines: d.lines,
    media: d.media.length
      ? d.media.map((m) => ({
          kind: m.kind as 'image' | 'video' | 'audio',
          url: m.url,
          poster_url: m.poster_url,
          width: m.width,
          height: m.height,
          duration_ms: m.duration_ms,
          is_gif: m.is_gif,
        }))
      : null,
  }
}

/**
 * Pure reducer for editor state.
 */
export function editorReducer(state: EditorDraft, action: EditorAction): EditorDraft {
  switch (action.type) {
    case 'hydrate':
      return { ...action.draft }

    case 'setField':
      return { ...state, [action.field]: action.value }

    case 'setLines':
      return { ...state, lines: action.lines }

    case 'setTags':
      return { ...state, [action.field]: action.value }

    case 'setMeta':
      return { ...state, [action.field]: action.value }

    case 'setMedia':
      return { ...state, media: action.media }

    case 'changeFormat': {
      const newFmt = action.format
      const oldGroup = groupOf(state.format)
      const newGroup = groupOf(newFmt)

      if (oldGroup === newGroup) {
        // Same group: just update format, keep all content fields intact
        return { ...state, format: newFmt }
      }

      // Crossing groups — build new content fields by keeping only what's shared
      const newState: EditorDraft = {
        ...state,
        format: newFmt,
        // Reset all content-bearing fields first
        text: '',
        setup: '',
        punchline: '',
        lines: null,
        media: [],
      }

      if (newGroup === 'knock') {
        // Moving TO knock: start fresh with empty lines array
        newState.lines = []
      } else if (newGroup === 'text') {
        // Moving TO text-group: keep `text` if coming from text-group (covered above),
        // or start fresh. `lines` stays null (already set).
        // If old group was 'text' we'd have returned early above, so here oldGroup is 'sp' or 'knock'
        // — text was empty/irrelevant in those formats anyway, so '' is correct.
        newState.lines = null
      } else if (newGroup === 'sp') {
        // Moving TO sp-group: keep setup/punchline if coming from sp (covered above).
        // Otherwise (from text or knock/media): start fresh.
        newState.lines = null
      } else if (newGroup === 'media') {
        // Moving TO media-group: media/lines start fresh (media already reset above).
        newState.lines = null
      }

      // The ImageEditor's caption field IS `setup` — sp↔media crossings share
      // it, same as the sp-group shares setup/punchline with itself.
      if (newGroup === 'media' && oldGroup === 'sp') newState.setup = state.setup
      if (newGroup === 'sp' && oldGroup === 'media') newState.setup = state.setup

      return newState
    }

    default:
      return state
  }
}
