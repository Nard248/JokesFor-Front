import { useState } from 'react'
import { Link } from 'react-router'
import { History, ArrowRight, Bookmark, BookmarkCheck, Share2, Sparkles, Music } from 'lucide-react'
import { FlowAppShell } from '@/components/FlowAppShell'
import { useTodaysJoke, useDailyJokeHistory } from '@/features/daily-joke'
import { useAuth } from '@/features/auth'
import { useSaveJoke } from '@/features/saved-jokes'
import { recordShare, useDwell } from '@/features/telemetry'
import { trackReveal } from '@/lib/telemetry'
import type { JokeMediaItem } from '@/lib/api'
import { jokeProvenance, type JokeProvenance } from '@/lib/jokeProvenance'
import { JokeProvenanceBadges } from '@/components/JokeProvenanceBadges'
import { Seo, jokeShareUrl } from '@/lib/seo'

/**
 * DailyJokePage — reskinned in iteration 4 to match FlowCanvasPage's
 * Today-hero treatment. Linked from FlowCanvas's "See history" + "Today's
 * joke" quick action.
 *
 * Sections:
 *   1. Hero JOTD card with reveal-on-tap punchline
 *   2. History grid — 7-day archive style tiles
 */
export function DailyJokePage() {
  const { data: today, isLoading: loadingToday, error: todayError, refetch: retryToday } = useTodaysJoke()
  const { data: history, isLoading: loadingHistory, isError: historyError } = useDailyJokeHistory()
  const { isAuthenticated } = useAuth()

  return (
    <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
      <Seo
        title="Daily joke · JokesFor"
        description="A fresh joke every day — new material, new laugh, every single morning."
        canonicalPath="/daily"
      />
      <FlowAppShell active="today">
        <div style={{ padding: '40px 0' }}>
          {/* Hero strip */}
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <span className="eyebrow-mono">{today?.issue_label ? `Daily · ${today.issue_label}` : 'Daily'}</span>
              <h1
                style={{
                  marginTop: 8,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 900,
                  fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                  letterSpacing: '-0.02em',
                  color: '#1A1A1A',
                  lineHeight: 1.05,
                }}
              >
                Today's <em className="wink">joke.</em>
              </h1>
              <p style={{ marginTop: 6, fontSize: 18, color: '#52525B' }}>
                {/* Only a signed-in reader's daily joke is personalized (the API
                    serves anonymous visitors a date-derived editorial pick), so
                    "Picked for you" is shown to signed-in readers only (COPY-003). */}
                {isAuthenticated ? 'One per morning. Fresh. Picked for you.' : 'One per morning. Fresh.'}
              </p>
            </div>
            {/* Signed out, this page IS Today (the nav's Today points here) and
                /flow-canvas is a sign-in wall, so the link is for members only. */}
            {isAuthenticated && <Link
              to="/flow-canvas"
              style={{
                color: '#6A1CF6',
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                minHeight: 44,
              }}
            >
              Back to Today <ArrowRight size={14} />
            </Link>}
          </div>

          {/* Hero JOTD */}
          <div style={{ marginTop: 32 }}>
            {loadingToday ? <JotdSkeleton /> : !today?.joke ? <div role="status" style={{ padding: 24, border: '1px solid #E9E8E7', borderRadius: 18 }}>
              {/* No error (an empty 204) or a 404 means there is simply no
                  joke today; only a real failure says it could not load and
                  offers Try again. Both controls are 44px tall (rule 3.2) and
                  Try again looks like a button (rule 3.1). */}
              <p>{!todayError || (todayError as { response?: { status?: number } })?.response?.status === 404 ? 'No daily joke yet.' : 'The daily joke could not be loaded.'}</p>
              <p style={{ color: '#52525B', marginTop: 8 }}>Explore the collection.</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginTop: 12 }}>
                {todayError && (todayError as { response?: { status?: number } })?.response?.status !== 404 && (
                  <button
                    type="button"
                    onClick={() => void retryToday()}
                    style={{ minHeight: 44, padding: '0 18px', borderRadius: 9999, border: '1.5px solid #6A1CF6', background: '#fff', color: '#6A1CF6', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}
                  >
                    Try again
                  </button>
                )}
                <Link to="/explore" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'var(--primary)', textDecoration: 'underline', fontWeight: 600 }}>Explore jokes</Link>
              </div>
            </div> : <JotdHero key={today.joke.id} language={today.joke.language?.code} provenance={jokeProvenance(today.joke)} jokeId={today?.joke?.id} text={today?.joke?.text} setup={today?.joke?.setup} punchline={today?.joke?.punchline} media={today?.joke?.media} date={today?.date} />}
          </div>

          {/* History */}
          <section style={{ marginTop: 56 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                borderBottom: '2px solid #1A1A1A',
                paddingBottom: 12,
                flexWrap: 'wrap',
                gap: 12,
              }}
            >
              <div>
                <span className="eyebrow-mono">History · The week in punchlines</span>
                <h2
                  style={{
                    fontFamily: 'var(--font-serif)',
                    fontStyle: 'italic',
                    fontWeight: 600,
                    fontSize: 28,
                    marginTop: 4,
                    color: '#1A1A1A',
                  }}
                >
                  Every joke we've sent.
                </h2>
              </div>
              <span className="tag-flow">
                <History size={10} style={{ marginRight: 4 }} />
                Archive
              </span>
            </div>
            {loadingHistory ? (
              <HistorySkeleton />
            ) : !isAuthenticated ? (
              <p style={{ marginTop: 24, fontSize: 14, color: 'var(--color-text-secondary)' }}>
                <Link to="/login" style={{ color: 'var(--primary)', textDecoration: 'underline' }}>Sign in</Link> to see every daily joke you've been sent.
              </p>
            ) : history && history.length > 0 ? (
              <div
                style={{
                  marginTop: 18,
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: 16,
                }}
              >
                {history.slice(0, 12).map((entry, i) => (
                  <HistoryTile key={entry.date ?? i} language={entry.joke?.language?.code} text={entry.joke?.text} date={entry.date} index={i} />
                ))}
              </div>
            ) : (
              <p style={{ marginTop: 24, fontSize: 14, color: 'var(--color-text-secondary)' }}>
                {historyError
                  ? 'History could not be loaded. Try again later.'
                  : 'No history yet. Come back tomorrow for the next one.'}
              </p>
            )}
          </section>
        </div>
      </FlowAppShell>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// JOTD hero — adapted from FlowCanvas's hero card.
// ──────────────────────────────────────────────────────────────────────────

interface JotdHeroProps {
  jokeId?: number
  language?: string
  provenance?: JokeProvenance
  setup?: string | null
  punchline?: string | null
  text?: string
  media?: JokeMediaItem[] | null
  date?: string
}

function JotdHero({ jokeId, language, provenance, setup, punchline, text, media, date }: JotdHeroProps) {
  const [revealed, setRevealed] = useState(false)
  const [saved, setSaved] = useState(false)
  const saveJoke = useSaveJoke()
  // Read-time on the daily hero. No-op until the joke id resolves.
  const dwellRef = useDwell<HTMLElement>(jokeId, 'daily')

  const hasMedia = (media?.length ?? 0) > 0
  const isSetupPunch = !!(setup && punchline)
  const headlineText = isSetupPunch ? null : text ?? setup ?? ''

  const handleReveal = () => {
    setRevealed(true)
    if (jokeId) trackReveal(jokeId, 'daily')
  }

  const handleSave = () => {
    if (saved || !jokeId) return
    setSaved(true)
    saveJoke.mutate({ jokeId }, { onError: () => setSaved(false) })
  }

  const handleShare = () => {
    if (!jokeId) return
    const url = jokeShareUrl(jokeId)
    navigator.clipboard?.writeText(url).catch(() => { /* best-effort */ })
    recordShare(jokeId, 'copy')
  }

  const dateline = date
    ? new Date(date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
    : new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <article
      ref={dwellRef}
      lang={language}
      style={{
        background: 'linear-gradient(160deg, #FFFFFF 0%, #FBFAF7 100%)',
        border: '1px solid #E9E8E7',
        borderRadius: 24,
        padding: 'clamp(28px, 4vw, 40px)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        aria-hidden
        style={{
          position: 'absolute',
          top: -60,
          right: -60,
          width: 240,
          height: 240,
          borderRadius: '50%',
          background: 'radial-gradient(circle, #F2E9FF, transparent 70%)',
        }}
      />
      <header lang="en" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', flexWrap: 'wrap', gap: 8 }}>
        <span className="tag-flow">{dateline}</span>
        <span className="eyebrow-mono">{hasMedia ? 'Image' : isSetupPunch ? 'Setup → Punchline' : 'One-liner'}</span>
      </header>
      <JokeProvenanceBadges provenance={provenance} style={{ marginTop: 12, position: 'relative' }} />

      {hasMedia ? (
        <div style={{ marginTop: 32, position: 'relative' }}>
          <span lang="en" className="eyebrow-mono" style={{ color: '#6A1CF6' }}>
            Setup
          </span>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 'clamp(1.25rem, 2.5vw, 1.875rem)',
              color: '#1A1A1A',
              lineHeight: 1.25,
              marginTop: 8,
              maxWidth: 640,
            }}
          >
            {setup}
          </div>
          <span lang="en" className="eyebrow-mono" style={{ color: '#6A1CF6', marginTop: 32, display: 'block' }}>
            Punchline
          </span>
          {/* Kind-aware: video shows its poster stub (never the raw mp4 url);
              audio has no visual frame at all, so it gets the same static
              Music-icon placeholder as JokeRenderer's audio card. The daily
              hero stays image-based either way — no players here, reveal
              behaves as before. */}
          {media![0].kind === 'audio' ? (
            <div
              onClick={handleReveal}
              className={`punch-blur ${revealed ? 'is-revealed' : ''}`}
              data-testid="daily-audio-placeholder"
              style={{
                cursor: revealed ? 'default' : 'pointer',
                marginTop: 8,
                maxWidth: 640,
                height: 88,
                borderRadius: 14,
                overflow: 'hidden',
                background: '#F2E9FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Music size={28} color="#6A1CF6" aria-hidden />
            </div>
          ) : (
            <div
              onClick={handleReveal}
              className={`punch-blur ${revealed ? 'is-revealed' : ''}`}
              style={{
                cursor: revealed ? 'default' : 'pointer',
                marginTop: 8,
                maxWidth: 640,
                aspectRatio: media![0].width && media![0].height ? `${media![0].width} / ${media![0].height}` : '4 / 3',
                borderRadius: 14,
                overflow: 'hidden',
                background: '#F1EFEC',
              }}
            >
              <img
                src={(media![0].kind === 'video' ? media![0].poster_url : media![0].url) ?? undefined}
                alt={setup ?? undefined}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          )}
        </div>
      ) : isSetupPunch ? (
        <div style={{ marginTop: 32, position: 'relative' }}>
          <span lang="en" className="eyebrow-mono" style={{ color: '#6A1CF6' }}>
            Setup
          </span>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 'clamp(1.25rem, 2.5vw, 1.875rem)',
              color: '#1A1A1A',
              lineHeight: 1.25,
              marginTop: 8,
              maxWidth: 640,
            }}
          >
            {setup}
          </div>
          <span lang="en" className="eyebrow-mono" style={{ color: '#6A1CF6', marginTop: 32, display: 'block' }}>
            Punchline
          </span>
          <div
            onClick={handleReveal}
            className={`punch-blur ${revealed ? 'is-revealed' : ''}`}
            style={{
              cursor: revealed ? 'default' : 'pointer',
              marginTop: 8,
              fontFamily: 'var(--font-display)',
              fontWeight: 900,
              fontSize: 'clamp(2rem, 5vw, 4rem)',
              letterSpacing: '-0.025em',
              color: '#1A1A1A',
              lineHeight: 1.15,
            }}
          >
            {punchline}
          </div>
          {!revealed && (
            <button
              lang="en"
              type="button"
              onClick={handleReveal}
              className="btn-flow-reward"
              style={{ marginTop: 24 }}
            >
              <Sparkles size={16} /> Reveal punchline
            </button>
          )}
        </div>
      ) : (
        <div
          style={{
            marginTop: 32,
            fontFamily: 'var(--font-display)',
            fontWeight: 900,
            fontSize: 'clamp(1.75rem, 4vw, 3rem)',
            letterSpacing: '-0.02em',
            color: '#1A1A1A',
            lineHeight: 1.15,
            position: 'relative',
          }}
        >
          {headlineText}
        </div>
      )}

      <footer lang="en"
        style={{
          marginTop: 32,
          paddingTop: 24,
          borderTop: '1px solid #E9E8E7',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          position: 'relative',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        {/* Engagement-stat literals removed — no real per-joke counts here yet. */}
        <div />
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={handleSave}
            aria-pressed={saved}
            className={saved ? 'btn-flow-reward' : 'btn-flow-ghost'}
            style={{ height: 44 }}
          >
            {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
            {saved ? 'Saved' : 'Save'}
          </button>
          <button type="button" onClick={handleShare} className="btn-flow-ghost" style={{ height: 44 }}>
            <Share2 size={14} /> Share
          </button>
        </div>
      </footer>
    </article>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// History tile
// ──────────────────────────────────────────────────────────────────────────

function HistoryTile({ text, date, index, language }: { text?: string; date?: string; index: number; language?: string }) {
  const tints = ['transparent', 'rgba(202, 253, 0, 0.12)', '#F2E9FF', 'rgba(255, 201, 101, 0.18)']
  const bg = tints[index % tints.length]
  const dateline = date ? new Date(date) : null
  const day = dateline?.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase() ?? '—'

  return (
    <button lang={language}
      type="button"
      style={{
        padding: 24,
        background: bg,
        borderRadius: 18,
        border: bg === 'transparent' ? '1px solid #E9E8E7' : '0',
        textAlign: 'left',
        cursor: 'pointer',
        minHeight: 180,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 12,
        fontFamily: 'inherit',
        color: 'inherit',
      }}
    >
      <div>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: '0.2em', color: '#52525B' }}>
          {day}
        </div>
        <div
          style={{
            fontFamily: 'var(--font-serif)',
            fontStyle: 'italic',
            fontSize: 16,
            marginTop: 12,
            lineHeight: 1.35,
            color: '#1A1A1A',
          }}
        >
          "{(text ?? '').slice(0, 140)}{(text?.length ?? 0) > 140 ? '…' : ''}"
        </div>
      </div>
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 10,
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          color: '#52525B',
        }}
      >
        Open →
      </div>
    </button>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Skeletons
// ──────────────────────────────────────────────────────────────────────────

function JotdSkeleton() {
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid #E9E8E7',
        borderRadius: 24,
        padding: 40,
        minHeight: 300,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ height: 22, width: 180, background: '#F2F0F0', borderRadius: 6 }} />
        <div style={{ height: 28, background: '#F2F0F0', borderRadius: 6, width: '70%' }} />
        <div style={{ height: 60, background: '#F2F0F0', borderRadius: 6, marginTop: 16 }} />
      </div>
    </div>
  )
}

function HistorySkeleton() {
  return (
    <div
      style={{
        marginTop: 18,
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
        gap: 16,
      }}
    >
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          style={{
            padding: 24,
            background: '#FBFAF7',
            border: '1px solid #E9E8E7',
            borderRadius: 18,
            minHeight: 180,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ height: 12, width: 80, background: '#F2F0F0', borderRadius: 4 }} />
          <div style={{ height: 56, background: '#F2F0F0', borderRadius: 6 }} />
        </div>
      ))}
    </div>
  )
}
