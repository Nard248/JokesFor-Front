import { useQuery } from '@tanstack/react-query'
import type { ContentDraft, Taxon } from '../types'
import { displayStatus } from '../types'
import { contentAdapter } from '../adapter'
import { createKeys } from '../queries'
import { FORMAT_LABEL } from '@/components/jokeFormats'
import { FormatIcon } from '@/features/create/editors/FormatIconComponent'
import { StatusBadge } from './StatusBadge'

interface DraftCardProps {
  draft: ContentDraft
  onClick: () => void
}

function formatRelativeTime(isoString: string): string {
  const date = new Date(isoString)
  const now = Date.now()
  const diff = now - date.getTime()
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

function getExcerpt(draft: ContentDraft, maxChars = 100): string {
  const text = (draft.text || draft.setup || draft.lines?.find((l) => l.trim()) || '').trim()
  return text.length > maxChars ? text.slice(0, maxChars) + '…' : text
}

/** "office-banter" → "Office banter": readable fallback while the taxonomy loads. */
function humanizeSlug(slug: string): string {
  const words = slug.replace(/[-_]+/g, ' ').trim()
  return words ? words[0].toUpperCase() + words.slice(1) : slug
}

/**
 * Display labels for a draft's themes (context-tag slugs) and categories (tone
 * names from the list API, slugs after a local edit). Resolves slugs through
 * the cached taxonomy (same query keys as useContextTags/useTones, so the
 * Studio and editor share one fetch) and drops case-insensitive duplicates,
 * so a "puns" theme next to a "Puns" tone shows once.
 */
function useDraftLabels(draft: ContentDraft, max = 3): string[] {
  const { data: themes } = useQuery({
    queryKey: createKeys.taxonomy.themes,
    queryFn: () => contentAdapter.contextTags(),
    staleTime: 1000 * 60 * 60,
    enabled: draft.themes.length > 0,
  })
  const { data: tones } = useQuery({
    queryKey: createKeys.taxonomy.tones,
    queryFn: () => contentAdapter.tones(),
    staleTime: 1000 * 60 * 60,
    enabled: draft.categories.length > 0,
  })
  const nameFor = (value: string, taxa: Taxon[] | undefined) =>
    taxa?.find((t) => t.slug === value || t.name === value)?.name ?? humanizeSlug(value)

  const seen = new Set<string>()
  const labels: string[] = []
  for (const label of [
    ...draft.themes.map((t) => nameFor(t, themes)),
    ...draft.categories.map((c) => nameFor(c, tones)),
  ]) {
    const key = label.toLocaleLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    labels.push(label)
  }
  return labels.slice(0, max)
}

export function DraftCard({ draft, onClick }: DraftCardProps) {
  const excerpt = getExcerpt(draft)
  const relativeTime = formatRelativeTime(draft.lastEditedAt)
  const labels = useDraftLabels(draft)
  const formatName = FORMAT_LABEL[draft.format] ?? 'joke'

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault() // Space must not also scroll the page
          onClick()
        }
      }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        padding: '14px 18px',
        borderRadius: 16,
        border: '1.5px solid #E9E8E7',
        background: '#FFFFFF',
        cursor: 'pointer',
        // min-width 0 lets a long unbroken excerpt wrap inside the column
        // instead of widening the Studio past the phone viewport.
        minWidth: 0,
        // No `outline: none`: the global focus-visible ring must show here.
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: '#6A1CF6', display: 'inline-flex', alignItems: 'center' }}>
              <FormatIcon slug={draft.format} size={16} />
            </span>
          <StatusBadge status={displayStatus(draft)} />
        </div>
        <span style={{ fontSize: 12, color: '#52525B' }}>{relativeTime}</span>
      </div>

      {excerpt ? (
        <p style={{ margin: 0, fontSize: 14, color: '#1A1A1A', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
          {excerpt}
        </p>
      ) : (
        <p style={{ margin: 0, fontSize: 14, color: '#52525B', lineHeight: 1.5, fontStyle: 'italic' }}>
          Untitled {formatName.toLowerCase()}
        </p>
      )}

      {labels.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {labels.map((label) => (
            <span
              key={label}
              style={{
                fontSize: 11,
                padding: '2px 8px',
                borderRadius: 999,
                background: '#F3F4F6',
                color: '#52525B',
              }}
            >
              {label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
