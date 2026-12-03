import { useParams, Link, useNavigate } from 'react-router'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { FlowAppShell } from '@/components/FlowAppShell'
import { FlowJokeCard } from '@/components/FlowJokeCard'
import { jokeToFlowData } from '@/components/flowJokeData'
import { usePack, useRecordPackProgress } from '@/features/packs'
import { useAuth } from '@/features/auth'
import { Seo, truncate } from '@/lib/seo'

// Neutral in every content mode (English-only MVP, decisions.md D-02 / item 7).
const PACK_UNAVAILABLE_COPY = 'This pack is unavailable.'

/**
 * PackDetailPage — editorial joke bundle.
 * URL: /packs/:slug
 *
 * Sections:
 *   1. Cover hero (cover_color, title, subtitle, description)
 *   2. Progress indicator if user has started
 *   3. Joke list (FlowJokeCard for each, ordered by entry.order)
 */
export function PackDetailPage() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { data: pack, isLoading, isError } = usePack(slug)
  const recordProgress = useRecordPackProgress(slug ?? '')
  const { isAuthenticated } = useAuth()
  // Progress is per account: anonymous readers would only get a 401.
  const saveProgress = (entryOrder: number) => {
    if (isAuthenticated) recordProgress.mutate(entryOrder)
  }

  if (isError) {
    return (
      <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
        <Seo
          title="Pack not found · JokesFor"
          description="This joke pack may have expired or been unpublished."
          canonicalPath={`/packs/${slug ?? ''}`}
        />
        <FlowAppShell active="library" showContentSelection>
          <div style={{ padding: '40px clamp(24px, 4vw, 56px)', maxWidth: 720, margin: '0 auto', textAlign: 'center' }}>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 900,
                fontSize: 32,
                color: '#1A1A1A',
                letterSpacing: '-0.02em',
              }}
            >
              Pack <em className="wink">not found.</em>
            </h2>
            <p style={{ marginTop: 8, color: '#52525B' }}>{PACK_UNAVAILABLE_COPY}</p>
            <Link
              to="/library"
              className="btn-flow-primary"
              style={{ display: 'inline-flex', marginTop: 16, height: 42, fontSize: 13, textDecoration: 'none' }}
            >
              Back to library <ArrowRight size={14} />
            </Link>
          </div>
        </FlowAppShell>
      </div>
    )
  }

  if (isLoading || !pack) {
    return (
      <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
        <Seo
          title="Joke Pack · JokesFor"
          description="A curated pack of jokes on JokesFor."
          canonicalPath={`/packs/${slug ?? ''}`}
        />
        <FlowAppShell active="library" showContentSelection>
          <div style={{ padding: '40px clamp(24px, 4vw, 56px)' }}>
            <PackSkeleton />
          </div>
        </FlowAppShell>
      </div>
    )
  }

  const lastReadEntry = pack.user_progress?.last_read_entry ?? 0
  const isCompleted = !!pack.user_progress?.completed_at
  // Copy before sorting: never mutate the React Query cache during render.
  const entries = [...pack.jokes].sort((a, b) => a.order - b.order)
  const heroFg = pickReadableTextColor(pack.cover_color)
  // How many entries the reader has read, counted from 1 like the list. The
  // stored last_read_entry is an entry *order*, and seeded packs number their
  // orders from 0, so showing it raw said "0 of 10" after reading entry 01.
  const readCount = pack.user_progress
    ? entries.filter((entry) => entry.order <= pack.user_progress!.last_read_entry).length
    : 0

  const handleStartReading = () => {
    // Record progress at entry 1 if not started yet, then jump to first joke detail.
    if (lastReadEntry === 0 && entries.length > 0) {
      saveProgress(1)
    }
    if (entries[0]) {
      navigate(`/jokes/${entries[0].joke.id}?source=pack`)
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
      <Seo
        title={`${truncate(pack.title, 60)} · JokesFor`}
        description={truncate(
          pack.description || pack.subtitle || `A curated pack of ${pack.joke_count} jokes on JokesFor.`,
          155,
        )}
        canonicalPath={`/packs/${pack.slug}`}
      />
      <FlowAppShell active="library" showContentSelection>
        <div style={{ padding: '40px clamp(24px, 4vw, 56px)', maxWidth: 1100, margin: '0 auto' }}>
          <button
            type="button"
            onClick={() => {
              // A pack opened straight from a shared link or QR code has no
              // in-app history: history.back would leave the app (about:blank).
              // React Router records the in-app depth as `idx`, as on joke pages.
              const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
              if (idx > 0) navigate(-1)
              else navigate('/explore')
            }}
            // Visually a small text link; .tap44 grows the hit area to 44px on touch.
            className="tap44"
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 14,
              color: '#52525B',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              marginBottom: 16,
            }}
          >
            <ArrowLeft size={14} /> Back
          </button>

          {/* Cover hero */}
          <article
            style={{
              padding: 'clamp(36px, 5vw, 56px)',
              background: pack.cover_color || 'linear-gradient(160deg, #FFE6B5, #FFC965)',
              color: heroFg,
              borderRadius: 24,
              position: 'relative',
              overflow: 'hidden',
              minHeight: 280,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 24,
            }}
          >
            <div>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  letterSpacing: '0.22em',
                  textTransform: 'uppercase',
                }}
              >
                {pack.is_featured ? 'Featured pack' : 'Pack'} · {pack.joke_count}{' '}
                {pack.joke_count === 1 ? 'joke' : 'jokes'}
              </span>
              <h1
                style={{
                  marginTop: 12,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 900,
                  fontSize: 'clamp(2.5rem, 5vw, 3.75rem)',
                  letterSpacing: '-0.025em',
                  lineHeight: 1.05,
                }}
              >
                {pack.title}
              </h1>
              {pack.subtitle && (
                <p
                  style={{
                    marginTop: 10,
                    fontFamily: 'var(--font-serif)',
                    fontStyle: 'italic',
                    fontSize: 'clamp(1.125rem, 1.8vw, 1.375rem)',
                    maxWidth: 600,
                  }}
                >
                  {pack.subtitle}
                </p>
              )}
              {pack.description && (
                <p style={{ marginTop: 14, fontSize: 16, maxWidth: 600, lineHeight: 1.5 }}>
                  {pack.description}
                </p>
              )}
            </div>

            {/* Progress indicator */}
            {pack.user_progress && (
              <ProgressIndicator
                lastRead={readCount}
                total={pack.joke_count}
                completed={isCompleted}
              />
            )}

            {entries.length > 0 && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleStartReading}
                  style={{
                    height: 52,
                    padding: '0 28px',
                    background: pickContrastBg(heroFg),
                    color: pickContrastFg(heroFg),
                    border: 0,
                    borderRadius: 9999,
                    fontFamily: 'var(--font-sans)',
                    fontWeight: 700,
                    fontSize: 16,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  {lastReadEntry === 0
                    ? 'Start reading'
                    : isCompleted
                    ? 'Read again'
                    : `Continue from ${lastReadEntry}`}{' '}
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
          </article>

          {/* Joke list */}
          <section style={{ marginTop: 48 }}>
            <span className="eyebrow-mono">All {pack.joke_count} jokes</span>
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 800,
                fontSize: 28,
                marginTop: 4,
                letterSpacing: '-0.02em',
                color: '#1A1A1A',
                marginBottom: 24,
              }}
            >
              The full <em className="wink">set.</em>
            </h2>
            {entries.length === 0 ? (
              // Every entry was filtered out (or none published): no dead
              // "Start reading" and no blank list, just the neutral notice.
              <p role="status" style={{ color: '#52525B', fontSize: 16, lineHeight: 1.5 }}>
                {PACK_UNAVAILABLE_COPY}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {entries.map((entry, index) => (
                  <PackEntry
                    key={entry.joke.id}
                    // Readers count from 1 whatever the stored order starts at
                    // (the seeded packs store 0-based orders).
                    position={index + 1}
                    joke={entry.joke}
                    isRead={index < readCount}
                    onOpen={() => saveProgress(entry.order)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </FlowAppShell>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────────────────────────────────

function ProgressIndicator({ lastRead, total, completed }: { lastRead: number; total: number; completed: boolean }) {
  const pct = Math.round((lastRead / Math.max(1, total)) * 100)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <div
        style={{
          flex: 1,
          minWidth: 200,
          height: 8,
          background: 'rgba(255, 255, 255, 0.3)',
          borderRadius: 4,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: 'rgba(255, 255, 255, 0.85)',
            transition: 'width 0.3s ease',
          }}
        />
      </div>
      <span
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 12,
          letterSpacing: '0.06em',
          fontWeight: 600,
        }}
      >
        {completed ? `Read all ${total}` : `${lastRead} of ${total}`}
      </span>
    </div>
  )
}

// Clicks on these (inside a card) are the control's own action, never "open".
const INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, label, video, audio, [role="button"]'

/**
 * One numbered pack entry. The card has its own controls (reveal, reactions,
 * Save, Share), so the entry is NOT a button (nested-interactive): it is a
 * plain container whose click opens the joke unless the click came from one
 * of those controls, plus an explicit "Open joke" link for keyboard and
 * screen-reader users.
 */
function PackEntry({
  position,
  joke,
  isRead,
  onOpen,
}: {
  position: number
  joke: import('@/lib/api').Joke
  isRead: boolean
  onOpen: () => void
}) {
  const navigate = useNavigate()
  const flow = jokeToFlowData(joke)
  if (!flow) return null // unknown format → skip render, don't garble

  const href = `/jokes/${joke.id}?source=pack`
  const number = String(position).padStart(2, '0')

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return
    const control = (e.target as Element | null)?.closest?.(INTERACTIVE_SELECTOR)
    if (control && e.currentTarget.contains(control)) return
    onOpen()
    navigate(href)
  }

  return (
    <div
      data-testid="pack-entry"
      onClick={handleContainerClick}
      style={{ position: 'relative', cursor: 'pointer' }}
    >
      <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start' }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: isRead ? '#CAFD00' : '#1A1A1A',
            color: isRead ? '#3A4A00' : '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: 'var(--font-display)',
            fontWeight: 900,
            fontSize: 14,
            flexShrink: 0,
            marginTop: 4,
          }}
        >
          {number}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <FlowJokeCard joke={flow} source="pack" loadReactions />
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
            <Link
              to={href}
              onClick={onOpen}
              aria-label={`Open joke ${number}`}
              // Text-sized link; .tap44 grows the hit area to 44px on touch.
              className="tap44"
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 14,
                color: '#6A1CF6',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              Open joke <ArrowRight size={14} aria-hidden />
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

function PackSkeleton() {
  return (
    <div>
      <div style={{ height: 280, background: '#F2F0F0', borderRadius: 24 }} />
      <div style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} style={{ height: 140, background: '#F2F0F0', borderRadius: 18 }} />
        ))}
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Tiny color helpers — adapt button/text colors to the pack's cover.
// ──────────────────────────────────────────────────────────────────────────

const LIGHT_INK = '#fff'
const DARK_INK = '#1A1A1A'

/** Parse the first #rgb / #rrggbb colour in a CSS colour or gradient string. */
function firstHexColor(css: string): [number, number, number] | null {
  const m = /#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])/i.exec(css)
  if (!m) return null
  const hex = m[1].length === 3 ? [...m[1]].map((ch) => ch + ch).join('') : m[1]
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
}

/** WCAG 2.x relative luminance of an sRGB colour. */
function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function contrastRatio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/**
 * Hero ink for a pack cover: whichever of white / ink has the higher WCAG
 * contrast against the cover colour (e.g. white on #6A1CF6 is 6.75:1, ink is
 * 2.58:1).
 */
function pickReadableTextColor(coverColor: string): string {
  // No cover → the default amber gradient below, which pairs with brown ink.
  if (!coverColor) return '#5F4200'
  const rgb = firstHexColor(coverColor)
  if (!rgb) return DARK_INK
  const bg = relativeLuminance(rgb)
  const white = contrastRatio(1, bg)
  const dark = contrastRatio(relativeLuminance(firstHexColor(DARK_INK)!), bg)
  return white > dark ? LIGHT_INK : DARK_INK
}

function pickContrastBg(fg: string): string {
  return fg === LIGHT_INK ? '#CAFD00' : '#1A1A1A'
}

function pickContrastFg(fg: string): string {
  return fg === LIGHT_INK ? '#3A4A00' : '#fff'
}
