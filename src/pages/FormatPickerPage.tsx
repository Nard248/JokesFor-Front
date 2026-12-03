import { useEffect } from 'react'
import { Seo } from '@/lib/seo'
import { useNavigate, useSearchParams, Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { FlowAppShell } from '@/components/FlowAppShell'
import { Skeleton } from '@/components/ui/skeleton'
import { useFormats, FormatTile, FORMAT_EXAMPLE, newJokeHref, readThemeParam } from '@/features/create'
import { FORMAT_SLUGS } from '@/features/create/types'
import type { FormatRule } from '@/features/create'
import { track } from '@/features/create/analytics'
import { useBreakpoint } from '@/hooks/useBreakpoint'

/** Fallback format entries (minimal, for error state) */
const FALLBACK_FORMAT_NAMES: Record<string, string> = {
  oneliner: 'One-liner',
  setup: 'Setup → Punchline',
  knock: 'Knock-knock',
  story: 'Story',
  anti: 'Anti-joke',
  observ: 'Observational',
  image: 'Image',
  // Fallback pinned to formats live in prod; the real catalog serves video/audio
  // once the wave-2 backend deploys — fallback only matters on catalog error,
  // where hiding beats a 400 draft-create.
}

const FALLBACK_FORMATS: FormatRule[] = FORMAT_SLUGS.filter(
  (slug) => slug !== 'video' && slug !== 'audio',
).map((slug, i) => ({
  id: i + 1,
  slug,
  name: FALLBACK_FORMAT_NAMES[slug] ?? slug,
  description: '',
  required_fields: [],
  forbidden_fields: [],
  constraints: {},
}))

/**
 * Picker order (UXC-018). The catalog arrives alphabetical, which put the
 * simplest and most common format, One-liner, sixth (~1,600px down on a phone).
 * Text formats go first, from quickest to write, then media. A slug the client
 * does not know yet keeps its catalog position after the known ones.
 */
const FORMAT_PRIORITY: readonly string[] = [
  'oneliner',
  'setup',
  'knock',
  'story',
  'observ',
  'anti',
  'image',
  'video',
  'audio',
]

function orderFormats(formats: readonly FormatRule[]): FormatRule[] {
  const rank = (slug: string) => {
    const i = FORMAT_PRIORITY.indexOf(slug)
    return i === -1 ? FORMAT_PRIORITY.length : i
  }
  // Array.prototype.sort is stable, so unknown slugs keep their catalog order.
  return [...formats].sort((a, b) => rank(a.slug) - rank(b.slug))
}

export function FormatPickerPage() {
  const navigate = useNavigate()
  const { isMobile } = useBreakpoint()
  const { data, isLoading, isError } = useFormats()
  // "Write a <Theme> joke" entry points arrive with ?theme=<slug>; carry it on.
  const [searchParams] = useSearchParams()
  const theme = readThemeParam(searchParams)

  // Single column on phones; auto-fitting tiles above. `minmax(0, …)` prevents
  // a tile's intrinsic width from forcing horizontal overflow.
  const gridColumns = isMobile ? '1fr' : 'repeat(auto-fit, minmax(260px, 1fr))'

  // Analytics: track page viewed once on mount
  useEffect(() => {
    track('format_picker_viewed')
  }, [])

  const formats = orderFormats(
    (isError || (!isLoading && !data?.length)) ? FALLBACK_FORMATS : (data ?? []),
  )

  return (
    <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
      <Seo title="Pick a format · JokesFor" canonicalPath="/create/new" />
      <FlowAppShell>
        <div style={{ padding: '40px 0', maxWidth: 900, margin: '0 auto' }}>
          {/* Back link */}
          <Link
            to="/create"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              color: '#6A1CF6',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 14,
              textDecoration: 'none',
              // 44px like the editor's Back link (was 21px tall, rule 3.2).
              minHeight: 44,
              marginBottom: 28,
            }}
          >
            <ArrowLeft size={16} />
            Back
          </Link>

          {/* Heading */}
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 900,
              fontSize: 'clamp(2rem, 5vw, 2.75rem)',
              letterSpacing: '-0.02em',
              color: '#1A1A1A',
              lineHeight: 1.05,
              marginBottom: 8,
            }}
          >
            Pick a format
          </h1>
          <p style={{ fontSize: 16, color: '#52525B', marginBottom: 32 }}>
            Choose the joke style that fits your idea best.
          </p>

          {/* Loading: skeleton grid */}
          {isLoading && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: gridColumns,
                gap: 16,
              }}
            >
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} style={{ height: 130, borderRadius: 18 }} />
              ))}
            </div>
          )}

          {/* Tiles grid */}
          {!isLoading && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: gridColumns,
                gap: 16,
              }}
            >
              {formats.map((format) => (
                <FormatTile
                  key={format.slug}
                  format={format}
                  example={FORMAT_EXAMPLE[format.slug] ?? ''}
                  onClick={() => {
                    track('format_selected', { format: format.slug })
                    navigate(newJokeHref(theme, format.slug))
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </FlowAppShell>
    </div>
  )
}
