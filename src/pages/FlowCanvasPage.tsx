import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Bookmark, BookmarkCheck, Share2, Dice5, Sparkles, ArrowRight, Music, Snowflake } from 'lucide-react'
import { useAuth } from '@/features/auth'
import { FlowJokeCard } from '@/components/FlowJokeCard'
import { jokeToFlowData } from '@/components/flowJokeData'
import { FlowAppShell } from '@/components/FlowAppShell'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { useTodayAugmented, useTomorrowTeaser, useTasteProfile } from '@/features/insights'
import { useStreak } from '@/features/streak'
import { useRollMysteryBox } from '@/features/mystery-box'
import { useFeaturedPack, usePacksInProgress } from '@/features/packs'
import { useJokeSearch } from '@/features/jokes'
import { useSaveJoke } from '@/features/saved-jokes'
import { useDailyJokeHistory } from '@/features/daily-joke'
import { useTopJokesters } from '@/features/trending'
import { usePublicIdentity } from '@/features/profile'
import { displayNameOf } from '@/lib/displayName'
import { recordShare, useDwell } from '@/features/telemetry'
import { trackReveal } from '@/lib/telemetry'
import { timeUntilDailyReset, dailyResetLocalLabel } from '@/lib/dailyReset'
import { Seo, jokeShareUrl } from '@/lib/seo'
import type { JokeMediaItem } from '@/lib/api'
import { Skeleton } from '@/components/ui/skeleton'

/**
 * Flow Canvas — the "Today" hub, redesigned per Docs/JokesFor/parts/flow-screens.jsx
 * (06 · TODAY screen).
 *
 * Implemented sections (iteration 2):
 *   ✓ Top app shell (logo + nav + streak chip + bell + avatar)
 *   ✓ Hero strip (greeting + Yesterday/Mystery box quick actions)
 *   ✓ JOTD hero card with reveal-punchline interaction
 *   ✓ Streak rail (lime card, 14-day visualization)
 *   ✓ Mystery box (free random discovery)
 *   ✓ Tomorrow teaser (dark card, blurred preview)
 *   ✓ "You stopped mid-sip" — continue yesterday's set
 *   ✓ "Three you'll probably save" — 3-up format-aware cards
 *   ✓ Brand pull-quote footer with countdown
 *
 * Deferred to follow-ups (need backend data we don't have yet):
 *   - 7-day archive newspaper strip
 *   - Top jokesters this week
 *   - Weekly special collection card
 *   - "How you've been laughing" stats
 *   - "Themes you laugh at most" pill cloud
 *   - "Test it on a friend" share preview
 */
export function FlowCanvasPage() {
  const { user } = useAuth()
  const { isMobile } = useBreakpoint()
  const [revealedJokeId, setRevealedJokeId] = useState<number | null>(null)
  const [savedJokeId, setSavedJokeId] = useState<number | null>(null)
  const saveJoke = useSaveJoke()
  // One roll mutation shared by the hero "Mystery box" button and the
  // Mystery box card, so both show the same pending state (QA-009).
  const mystery = useMysteryRoll()

  // Real-API data sources for the Today hub.
  const { data: today, isLoading: loadingToday, isError: todayError, error: todayErrorDetail } = useTodayAugmented()
  // Only a 404 means the selection matched nothing; anything else is a load failure.
  const todayUnmatched = (todayErrorDetail as { response?: { status?: number } } | null)?.response?.status === 404
  const revealed = !!today?.joke?.id && revealedJokeId === today.joke.id
  const saved = !!today?.joke?.id && savedJokeId === today.joke.id
  // Save/Share act on today's joke; until it exists they are disabled (VIS-007).
  const noJokeYet = !today?.joke?.id
  const disabledLook = noJokeYet ? { opacity: 0.5, cursor: 'not-allowed' } : {}
  const { data: streak, isLoading: loadingStreak } = useStreak()
  const { data: tomorrow, isLoading: loadingTomorrow } = useTomorrowTeaser()
  const { data: featuredPack } = useFeaturedPack()
  const { data: inProgressPacks } = usePacksInProgress()
  const { data: tasteProfile } = useTasteProfile('month')
  const { data: history } = useDailyJokeHistory()
  const { data: jokesters } = useTopJokesters(5)
  // "Three you'll probably save" — filter by user's top vibe; fall back to recent.
  const topVibe = tasteProfile?.top_vibe?.slug
  const { data: forYouJokes, isLoading: loadingForYou } = useJokeSearch(topVibe ? { vibe: topVibe, page_size: 3 } : { page_size: 3, ordering: '-created_at' })

  // Chosen display name → first name → no name. Never the username/email:
  // registration stores the email as the username (VIS-001).
  const { data: identity } = usePublicIdentity()
  const greetingName = displayNameOf(user, identity, '')

  // Read-time on the daily-joke hero (source 'daily'). No-op until id resolves.
  const heroDwellRef = useDwell<HTMLElement>(today?.joke?.id, 'daily')

  return (
    <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
      {/* A specific page title (A11Y-014), not the generic site title. */}
      <Seo title="Today · JokesFor" description="Your joke of the day, streak and picks." canonicalPath="/flow-canvas" />
      <FlowAppShell active="today">
        <div style={{ padding: '40px 0' }}>
          {/* ── Hero strip ─────────────────────────────────────── */}
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
            <div style={{ minWidth: 0, maxWidth: '100%' }}>
              <span className="eyebrow-mono">
                {formatDateline(today?.date)} · {today?.issue_label ?? 'Vol. I'}
              </span>
              <h1
                style={{
                  marginTop: 8,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 900,
                  fontSize: 'clamp(2rem, 4vw, 2.75rem)',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.05,
                  color: '#1A1A1A',
                  overflowWrap: 'anywhere',
                }}
              >
                {greetingName
                  ? <>Good {greetingTime()}, <em className="wink">{greetingName}.</em></>
                  : <>Good <em className="wink">{greetingTime()}.</em></>}
              </h1>
              <p style={{ marginTop: 6, fontSize: 18, color: '#52525B' }}>
                Your daily joke, plus more to explore whenever you like.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {/* "Yesterday" had no destination yet; hidden until one exists (QA-009). */}
              <button
                type="button"
                className="btn-flow-ghost"
                onClick={mystery.roll}
                disabled={mystery.isPending}
                aria-busy={mystery.isPending || undefined}
                style={{ height: isMobile ? 44 : undefined }}
              >
                <Dice5 size={14} /> {mystery.isPending ? 'Rolling…' : 'Mystery box'}{' '}
                <span className="tag-flow lime" style={{ marginLeft: 6 }}>
                  FREE
                </span>
              </button>
            </div>
          </div>

          {/* ── Main grid: JOTD hero + right rail ─────────────── */}
          <div style={{ marginTop: 32, display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.6fr) minmax(0, 1fr)', gap: isMobile ? 18 : 24, alignItems: 'start' }}>
            {/* JOTD hero */}
            <article
              ref={heroDwellRef}
              lang={today?.joke?.language?.code}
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
                data-testid="jotd-glow"
                style={{
                  position: 'absolute',
                  top: -60,
                  right: -60,
                  width: 240,
                  height: 240,
                  borderRadius: '50%',
                  background: 'radial-gradient(circle, #F2E9FF, transparent 70%)',
                  zIndex: 0,
                  pointerEvents: 'none',
                }}
              />
              <header lang="en"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  position: 'relative',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <span className="tag-flow">
                  Joke of the day · {today?.joke?.format?.name ?? (loadingToday ? 'Loading…' : 'Unavailable')}
                </span>
                <span className="eyebrow-mono">
                  {(today?.joke?.themes?.[0]?.name ?? today?.joke?.context_tags?.[0]?.name) || ' '}
                  {(today?.joke?.categories?.[0]?.name ?? today?.joke?.tones?.[0]?.name) ? ' · ' : ''}
                  {(today?.joke?.categories?.[0]?.name ?? today?.joke?.tones?.[0]?.name) || ''}
                </span>
              </header>
              {/* Content sits above the decorative glow (VIS-018). */}
              <div data-testid="jotd-content" style={{ position: 'relative', zIndex: 1 }}>
              {todayError && (todayUnmatched
                ? <p role="status" style={{ marginTop: 24 }}>No daily joke is available yet. <Link to="/explore">Explore the collection</Link>.</p>
                : <p role="status" style={{ marginTop: 24 }}>Today's joke could not be loaded. Try again later or <Link to="/explore">explore the collection</Link>.</p>)}
              {!todayError && <JotdBody
                joke={today?.joke}
                loading={loadingToday}
                revealed={revealed}
                onReveal={() => {
                  setRevealedJokeId(today?.joke?.id ?? null)
                  if (today?.joke?.id) trackReveal(today.joke.id, 'daily')
                }}
              />}
              </div>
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
                    onClick={() => {
                      const id = today?.joke?.id
                      if (saved || !id) return
                      setSavedJokeId(id)
                      saveJoke.mutate({ jokeId: id }, { onError: () => setSavedJokeId((current) => current === id ? null : current) })
                    }}
                    aria-pressed={saved}
                    disabled={noJokeYet}
                    className={saved ? 'btn-flow-reward' : 'btn-flow-ghost'}
                    style={{ height: 44, ...disabledLook }}
                  >
                    {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                    {saved ? 'Saved' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = today?.joke?.id
                      if (!id) return
                      const url = jokeShareUrl(id)
                      navigator.clipboard?.writeText(url).catch(() => { /* best-effort */ })
                      recordShare(id, 'copy')
                    }}
                    disabled={noJokeYet}
                    className="btn-flow-ghost"
                    style={{ height: 44, ...disabledLook }}
                  >
                    <Share2 size={14} /> Share
                  </button>
                </div>
              </footer>
            </article>

            {/* Right rail: streak + mystery box + tomorrow teaser */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              <StreakRail days={streak?.current_count ?? 0} streakState={streak} loading={loadingStreak} />
              <MysteryBox roll={mystery.roll} isPending={mystery.isPending} />
              <TomorrowTeaser tomorrow={tomorrow} loading={loadingTomorrow} />
            </div>
          </div>

          {/* ── You stopped mid-sip · continue yesterday's set ─── */}
          <ContinueBanner pack={inProgressPacks?.[0]} />

          {/* ── Three you'll probably save (3-up) ──────────────── */}
          <div style={{ marginTop: 48, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <span className="eyebrow-mono">Hand-picked from your vibes</span>
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 800,
                  fontSize: 32,
                  marginTop: 6,
                  letterSpacing: '-0.02em',
                  lineHeight: 1.05,
                  color: '#1A1A1A',
                }}
              >
                Three you'll <em className="wink">probably</em> save.
              </h2>
            </div>
            <Link
              to="/explore"
              style={{
                color: '#6A1CF6',
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                // 44px touch target (3.2); was a 21px-tall text link.
                minHeight: 44,
              }}
            >
              See more in Explore <ArrowRight size={14} />
            </Link>
          </div>
          <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 18 }}>
            {forYouJokes && forYouJokes.results.length > 0 ? (
              forYouJokes.results.slice(0, 3).map((j) => {
                const flow = jokeToFlowData(j)
                return flow && <FlowJokeCard key={j.id} joke={flow} source="feed" />
              })
            ) : loadingForYou ? (
              // Loading is not "empty" (VIS-007): placeholders, not the
              // still-learning message, while the picks are on their way.
              <div role="status" data-testid="for-you-loading" style={{ display: 'contents' }}>
                <span className="sr-only">Loading picks…</span>
                {[0, 1, 2].map((i) => (
                  <div key={i} aria-hidden="true" style={{ height: 180, borderRadius: 18, background: '#F2F0F0' }} />
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 15, color: '#52525B', gridColumn: '1 / -1', padding: '8px 0' }}>
                We're still learning your taste — read and save a few jokes and picks will show up here.
              </p>
            )}
          </div>

          {/* ── 7-day archive · newspaper strip ────────────────── */}
          <SevenDayArchive history={history} isMobile={isMobile} />

          {/* ── Top jokesters + Weekly special ─────────────────── */}
          <TopJokestersAndSpecial featuredPack={featuredPack} jokesters={jokesters} isMobile={isMobile} />

          {/* ── This-month stats + taste pills ─────────────────── */}
          <StatsRow tasteProfile={tasteProfile} />

          {/* ── Brand pull-quote footer ─────────────────────────── */}
          <BrandQuoteFooter issueLabel={today?.issue_label} isMobile={isMobile} />
        </div>
      </FlowAppShell>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// JOTD body — format-aware. Handles all 6 formats correctly.
// ──────────────────────────────────────────────────────────────────────────

interface JotdBodyProps {
  joke?: {
    id?: number
    setup: string | null
    punchline: string | null
    text: string
    lines?: string[] | null
    format?: { slug: string }
    media?: JokeMediaItem[] | null
  }
  loading?: boolean
  revealed: boolean
  onReveal: () => void
}

function JotdBody({ joke, loading, revealed, onReveal }: JotdBodyProps) {
  // The Reveal button disappears once used; keyboard focus moves to the
  // punchline it revealed instead of falling to <body> (3.3 focus order).
  const punchRef = useRef<HTMLDivElement>(null)
  const revealFromButton = (e: React.MouseEvent<HTMLButtonElement>) => {
    const hadFocus = document.activeElement === e.currentTarget
    onReveal()
    if (hadFocus) requestAnimationFrame(() => punchRef.current?.focus())
  }
  // Loading: a skeleton, not the "brewing" copy (VIS-007).
  if (!joke && loading) {
    return (
      <div style={{ marginTop: 32 }} data-testid="jotd-skeleton">
        <span role="status" className="sr-only">Loading today's joke…</span>
        <Skeleton style={{ height: 28, width: '85%' }} />
        <Skeleton style={{ height: 28, width: '60%', marginTop: 12 }} />
      </div>
    )
  }
  // Loaded but no joke yet
  if (!joke) {
    return (
      <div style={{ marginTop: 32 }}>
        <div
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 'clamp(1.25rem, 2.5vw, 1.875rem)',
            color: '#52525B',
            lineHeight: 1.25,
          }}
        >
          Today's joke is brewing — check back in a moment.
        </div>
      </div>
    )
  }

  const slug = (joke.format?.slug ?? '').toLowerCase()
  const isSetupPunch = slug === 'setup' || slug === 'setup-punchline' || slug === 'setup_punchline' || slug === 'anti' || slug === 'anti-joke' || slug === 'anti_joke'
  const isKnock = slug === 'knock' || slug === 'knock-knock' || slug === 'knock_knock'
  const isAnti = slug === 'anti' || slug === 'anti-joke' || slug === 'anti_joke'

  // Setup → Punchline (and anti-joke, which has the same shape)
  if (isSetupPunch && joke.setup && joke.punchline) {
    return (
      <div style={{ marginTop: 32, position: 'relative' }}>
        <span className="eyebrow-mono" style={{ color: '#6A1CF6' }}>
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
          {joke.setup}
        </div>
        <span className="eyebrow-mono" style={{ color: '#6A1CF6', marginTop: 32, display: 'block' }}>
          Punchline
        </span>
        <div
          ref={punchRef}
          tabIndex={-1}
          onClick={onReveal}
          className={`punch-blur ${revealed ? 'is-revealed' : ''}`}
          style={{
            cursor: revealed ? 'default' : 'pointer',
            marginTop: 8,
            fontFamily: 'var(--font-display)',
            fontWeight: 900,
            fontSize: 'clamp(2rem, 5vw, 4rem)',
            letterSpacing: '-0.025em',
            color: '#1A1A1A',
            lineHeight: 1.02,
          }}
        >
          {joke.punchline}
        </div>
        {isAnti && revealed && (
          <div
            style={{
              marginTop: 16,
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              letterSpacing: '0.22em',
              color: '#52525B',
              textTransform: 'uppercase',
            }}
          >
            * That's it. That's the joke.
          </div>
        )}
        {!revealed && (
          <button
            type="button"
            onClick={revealFromButton}
            className="btn-flow-reward"
            style={{ marginTop: 24 }}
          >
            <Sparkles size={16} /> Reveal punchline
          </button>
        )}
      </div>
    )
  }

  // Image — blurred media box, reveal via the same onReveal as setup→punchline.
  // The daily response contains content already filtered for this reader.
  const hasMedia = (joke.media?.length ?? 0) > 0
  if (hasMedia && joke.setup) {
    const first = joke.media![0]
    return (
      <div style={{ marginTop: 32, position: 'relative' }}>
        <span className="eyebrow-mono" style={{ color: '#6A1CF6' }}>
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
          {joke.setup}
        </div>
        <span className="eyebrow-mono" style={{ color: '#6A1CF6', marginTop: 32, display: 'block' }}>
          Punchline
        </span>
        {/* Kind-aware: video shows its poster stub (never the raw mp4 url);
            audio has no visual frame at all, so it gets the same static
            Music-icon placeholder as JokeRenderer's audio card. The daily
            hero stays image-based either way — no players here, reveal
            behaves as before. */}
        {first.kind === 'audio' ? (
          <MediaRevealTarget
            revealed={revealed}
            onReveal={onReveal}
            data-testid="daily-audio-placeholder"
            style={{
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
          </MediaRevealTarget>
        ) : (
          <MediaRevealTarget
            revealed={revealed}
            onReveal={onReveal}
            data-testid="daily-media-reveal"
            style={{
              marginTop: 8,
              maxWidth: 640,
              aspectRatio: first.width && first.height ? `${first.width} / ${first.height}` : '4 / 3',
              borderRadius: 14,
              overflow: 'hidden',
              background: '#F1EFEC',
            }}
          >
            <img
              src={(first.kind === 'video' ? first.poster_url : first.url) ?? undefined}
              alt={joke.setup}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </MediaRevealTarget>
        )}
        {/* The hero has no player, so a revealed clip would be a dead end:
            point to the joke page, which plays it (3.5 no dead ends). */}
        {revealed && (first.kind === 'audio' || first.kind === 'video') && joke.id != null && (
          <Link
            to={`/jokes/${joke.id}`}
            className="btn-flow-reward"
            style={{ marginTop: 16, display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, textDecoration: 'none' }}
          >
            {first.kind === 'audio' ? 'Listen to the punchline' : 'Watch the punchline'} <ArrowRight size={16} aria-hidden />
          </Link>
        )}
      </div>
    )
  }

  // Knock-knock — alternating bubbles
  if (isKnock && joke.lines && joke.lines.length > 0) {
    return (
      <div style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 540 }}>
        {joke.lines.map((line, i) => (
          <div
            key={i}
            style={{
              alignSelf: i % 2 === 0 ? 'flex-start' : 'flex-end',
              maxWidth: '85%',
              padding: '12px 18px',
              borderRadius: 18,
              background: i % 2 === 0 ? '#F2E9FF' : '#1A1A1A',
              color: i % 2 === 0 ? '#6A1CF6' : '#fff',
              fontFamily: 'var(--font-display)',
              fontWeight: i === joke.lines!.length - 1 ? 800 : 600,
              fontSize: 'clamp(1rem, 1.6vw, 1.25rem)',
              lineHeight: 1.3,
            }}
          >
            {line}
          </div>
        ))}
      </div>
    )
  }

  // One-liner / Observational / Story — single text
  // For observational, render in serif italic with a giant decorative quote.
  const isObserv = slug === 'observ' || slug === 'observational'
  const isStory = slug === 'story'

  if (isObserv) {
    return (
      <div style={{ marginTop: 32, position: 'relative', maxWidth: 760 }}>
        <span
          aria-hidden
          style={{
            position: 'absolute',
            top: -24,
            left: -8,
            fontFamily: 'var(--font-serif)',
            fontStyle: 'italic',
            fontSize: 96,
            lineHeight: 1,
            color: '#6A1CF6',
            opacity: 0.3,
          }}
        >
          “
        </span>
        <div
          style={{
            paddingLeft: 32,
            fontFamily: 'var(--font-serif)',
            fontStyle: 'italic',
            fontWeight: 500,
            fontSize: 'clamp(1.5rem, 3vw, 2.25rem)',
            color: '#1A1A1A',
            lineHeight: 1.3,
            textWrap: 'balance' as const,
          }}
        >
          {joke.text}
        </div>
      </div>
    )
  }

  if (isStory) {
    return (
      <div style={{ marginTop: 32, maxWidth: 720 }}>
        <span className="tag-flow amber" style={{ marginBottom: 16, display: 'inline-block' }}>
          📖 Story
        </span>
        <div
          style={{
            marginTop: 12,
            fontFamily: 'var(--font-serif)',
            fontWeight: 400,
            fontSize: 'clamp(1.125rem, 2vw, 1.375rem)',
            color: '#1A1A1A',
            lineHeight: 1.55,
            textWrap: 'pretty' as const,
          }}
        >
          {joke.text}
        </div>
      </div>
    )
  }

  // Default / one-liner: single big headline
  return (
    <div style={{ marginTop: 32 }}>
      <div
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 900,
          fontSize: 'clamp(2rem, 5vw, 4rem)',
          letterSpacing: '-0.025em',
          color: '#1A1A1A',
          lineHeight: 1.05,
          textWrap: 'balance' as const,
          maxWidth: 880,
        }}
      >
        {joke.text}
      </div>
    </div>
  )
}

/**
 * The blurred media punchline. Until revealed it is a real <button> (Tab +
 * Enter/Space reveal it, A11Y-001); once revealed it is a plain block, since
 * there is nothing left to do.
 */
function MediaRevealTarget({
  revealed,
  onReveal,
  style,
  children,
  'data-testid': testId,
}: {
  revealed: boolean
  onReveal: () => void
  style: React.CSSProperties
  children: React.ReactNode
  'data-testid'?: string
}) {
  const className = `punch-blur ${revealed ? 'is-revealed' : ''}`
  // The button is replaced by a plain block on reveal; keyboard focus follows
  // to that block instead of falling to <body> (3.3 focus order).
  const revealedRef = useRef<HTMLDivElement>(null)
  const focusAfterReveal = useRef(false)
  useEffect(() => {
    if (revealed && focusAfterReveal.current) {
      focusAfterReveal.current = false
      revealedRef.current?.focus()
    }
  }, [revealed])
  if (revealed) {
    return <div ref={revealedRef} tabIndex={-1} className={className} data-testid={testId} style={style}>{children}</div>
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        focusAfterReveal.current = document.activeElement === e.currentTarget
        onReveal()
      }}
      aria-label="Reveal punchline"
      className={className}
      data-testid={testId}
      style={{
        // Reset native button chrome so it looks exactly like the old block.
        display: 'block',
        width: '100%',
        padding: 0,
        border: 0,
        font: 'inherit',
        color: 'inherit',
        textAlign: 'inherit',
        cursor: 'pointer',
        ...style,
      }}
    >
      {children}
    </button>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Right-rail components
// ──────────────────────────────────────────────────────────────────────────

function StreakRail({ days, streakState, loading }: { days: number; streakState: ReturnType<typeof useStreak>['data']; loading?: boolean }) {
  // Use last_14_days from real backend if available; otherwise approximate.
  const cells = streakState?.last_14_days ?? Array.from({ length: 14 }).map(() => ({ status: 'pending' as const }))
  const cellColor = (status: string) => {
    if (status === 'read') return '#3A4A00'
    if (status === 'frozen') return '#7B5A00'
    if (status === 'missed') return 'rgba(58, 74, 0, 0.2)'
    return 'transparent' // pending
  }
  const cellBorder = (status: string) => (status === 'pending' ? '1px dashed #3A4A00' : '0')

  const atRisk = streakState?.streak_at_risk_today ?? false

  return (
    <div style={{ padding: 24, borderRadius: 18, background: '#CAFD00', color: '#3A4A00' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span className="eyebrow-mono" style={{ color: '#3A4A00' }}>
          Streak{atRisk ? ' · at risk today' : ''}
        </span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.18em' }}>
          {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase()}
        </span>
      </div>
      {loading ? (
        // A skeleton, not a false "0 days" (VIS-007).
        <div style={{ marginTop: 8 }} data-testid="streak-skeleton">
          <span role="status" className="sr-only">Loading your streak…</span>
          <Skeleton style={{ height: 64, width: 140, background: cellColor('missed') }} />
        </div>
      ) : (
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 64, lineHeight: 1, marginTop: 8 }}>
        {days} <span style={{ fontSize: 20 }}>{days === 1 ? 'day' : 'days'}</span>
      </div>
      )}
      {/* Each day is a labelled image ("Dec 2: read"); frozen days also carry a
          snowflake so the state is not conveyed by colour alone (A11Y-009). */}
      <div
        role="group"
        aria-label={`Last ${cells.length} days`}
        style={{ marginTop: 14, display: 'grid', gridTemplateColumns: `repeat(${cells.length}, 1fr)`, gap: 3 }}
      >
        {cells.map((cell, i) => (
          <div
            key={i}
            role="img"
            aria-label={streakCellLabel(cell)}
            data-status={cell.status}
            style={{
              height: 14,
              borderRadius: 3,
              background: cellColor(cell.status),
              border: cellBorder(cell.status),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {cell.status === 'frozen' && <Snowflake size={10} color="var(--color-lime)" aria-hidden />}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 14, fontSize: 13, fontFamily: 'var(--font-display)', fontWeight: 600 }}>
        {loading ? (
          <Skeleton style={{ height: 16, width: '60%', background: cellColor('missed') }} />
        ) : atRisk ? (
          <>
            Read today to <em className="wink" style={{ color: '#3A4A00' }}>save it.</em>
          </>
        ) : days > 0 ? (
          <>
            Longest: <em className="wink" style={{ color: '#3A4A00' }}>{plural(streakState?.longest_count ?? days, 'day')}.</em>
          </>
        ) : (
          <>
            Read today to <em className="wink" style={{ color: '#3A4A00' }}>start a streak.</em>
          </>
        )}
      </div>
    </div>
  )
}

/** Roll the mystery box and open the joke it lands on. */
function useMysteryRoll() {
  const mutation = useRollMysteryBox()
  const navigate = useNavigate()
  const roll = () => {
    if (mutation.isPending) return
    mutation.mutate(undefined, {
      onSuccess: (data) => navigate(`/jokes/${data.joke.id}?source=mystery`),
    })
  }
  return { roll, isPending: mutation.isPending }
}

function MysteryBox({ roll, isPending }: { roll: () => void; isPending: boolean }) {
  return (
    <div style={{ padding: 24, borderRadius: 18, background: '#FFC965', color: '#5F4200', position: 'relative', overflow: 'hidden' }}>
      <span className="eyebrow-mono" style={{ color: '#5F4200' }}>
        Mystery box · Free discovery
      </span>
      <h2
        style={{
          marginTop: 8,
          color: '#5F4200',
          fontFamily: 'var(--font-display)',
          fontWeight: 800,
          fontSize: 28,
          lineHeight: 1.1,
          letterSpacing: '-0.02em',
        }}
      >
        Roll for a <em className="wink" style={{ color: '#5F4200' }}>random</em> joke.
      </h2>
      <p style={{ fontSize: 13, marginTop: 6, marginBottom: 14, color: '#5F4200' }}>
        Find another joke from your vibes.
      </p>
      <button
        type="button"
        onClick={roll}
        disabled={isPending}
        style={{
          background: '#5F4200',
          color: '#FFC965',
          height: 44,
          padding: '0 24px',
          border: 0,
          borderRadius: 9999,
          fontFamily: 'var(--font-sans)',
          fontWeight: 700,
          fontSize: 14,
          cursor: isPending ? 'wait' : 'pointer',
          opacity: isPending ? 0.5 : 1,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Dice5 size={14} /> {isPending ? 'Rolling…' : 'Roll'}
      </button>
    </div>
  )
}

function TomorrowTeaser({
  tomorrow,
  loading = false,
}: {
  tomorrow: ReturnType<typeof useTomorrowTeaser>['data']
  loading?: boolean
}) {
  const previewText = tomorrow?.preview ?? "Tomorrow's joke is brewing…"
  // No "Format: TBD" placeholder copy (VIS-007): the line waits for the format.
  const formatName = tomorrow?.format ? formatLabel(tomorrow.format) : null
  // Next joke drops at midnight UTC — shown in the reader's local time.
  const resetLocal = dailyResetLocalLabel()
  return (
    <div style={{ padding: 24, borderRadius: 18, background: '#0F0E12', color: '#fff' }}>
      <span className="eyebrow-mono" style={{ color: 'rgba(255,255,255,0.6)' }}>
        Next joke · {resetLocal}
      </span>
      {loading ? (
        // Loading: skeleton bars, not the "brewing" empty-state copy (VIS-007).
        <div role="status" aria-label="Loading tomorrow's joke" style={{ marginTop: 10 }}>
          <Skeleton style={{ height: 18, width: '85%', background: 'rgba(255,255,255,0.12)' }} />
          <Skeleton style={{ height: 18, width: '55%', marginTop: 8, background: 'rgba(255,255,255,0.12)' }} />
        </div>
      ) : (
        <div
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 18,
            marginTop: 10,
            lineHeight: 1.4,
            filter: 'blur(8px)',
            color: 'rgba(255,255,255,0.85)',
          }}
        >
          {previewText}
        </div>
      )}
      {formatName && (
        <div style={{ marginTop: 14, fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>
          Format: <span style={{ color: '#CAFD00' }}>{formatName}</span>
        </div>
      )}
    </div>
  )
}

function ContinueBanner({ pack }: { pack?: { slug: string; title: string; joke_count: number; user_progress: { last_read_entry: number; total_entries: number } | null } }) {
  if (!pack || !pack.user_progress) return null
  const { last_read_entry, total_entries } = pack.user_progress
  const remaining = total_entries - last_read_entry

  return (
    <div
      style={{
        marginTop: 48,
        padding: '22px 28px',
        background: '#F2E9FF',
        border: '1px solid #E8DAFF',
        borderRadius: 18,
        display: 'flex',
        alignItems: 'center',
        gap: 24,
        flexWrap: 'wrap',
      }}
    >
      <div
        style={{
          width: 54,
          height: 54,
          borderRadius: 14,
          background: '#6A1CF6',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: 'var(--font-display)',
          fontWeight: 900,
          fontSize: 22,
        }}
      >
        {last_read_entry}/{total_entries}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <span className="eyebrow-mono" style={{ color: '#6A1CF6' }}>
          You stopped mid-sip
        </span>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 20, marginTop: 4 }}>
          Finish <em className="wink">"{pack.title}"</em> — {remaining} {remaining === 1 ? 'joke' : 'jokes'} left.
        </div>
      </div>
      {/* "Skip" had no behaviour; hidden until dismissing a pack exists (QA-009). */}
      <div style={{ display: 'flex', gap: 8 }}>
        <Link to={`/packs/${pack.slug}`} className="btn-flow-primary" style={{ height: 42, fontSize: 13, textDecoration: 'none' }}>
          Continue <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// 7-day archive — newspaper-strip layout, built entirely from the real
// /daily-jokes/history/ feed. Hidden until there's real history to show.
// ──────────────────────────────────────────────────────────────────────────

function SevenDayArchive({
  history,
  isMobile,
}: {
  history?: { joke: { text: string; format?: { name: string }; media?: JokeMediaItem[] }; date: string }[]
  isMobile?: boolean
}) {
  // No real history yet → render nothing rather than a fabricated week.
  if (!history || history.length === 0) return null

  const tints = ['transparent', 'rgba(202, 253, 0, 0.12)', '#F2E9FF', 'rgba(255, 201, 101, 0.18)', 'transparent', '#F2E9FF', 'transparent']
  const days = history.slice(0, 7).map((h, i) => {
    const d = new Date(h.date)
    const media0 = h.joke?.media?.[0]
    // Kind-aware thumbnail: a poster (video) wins if present; otherwise only
    // an actual image url is usable. Audio (and a poster-less video) has no
    // still to show — thumbUrl stays undefined and the tile falls back to the
    // joke text below (no raw mp4/mp3 url ever reaches an <img src>).
    const thumbUrl = media0?.poster_url ?? (media0?.kind === 'image' ? media0.url : undefined) ?? undefined
    return {
      key: h.date,
      d: d.toLocaleDateString('en-US', { weekday: 'short' }),
      date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      t: (h.joke?.text ?? '').slice(0, 60),
      v: h.joke?.format?.name ?? '',
      bg: tints[i % tints.length],
      thumbUrl,
    }
  })

  return (
    <div style={{ marginTop: 56 }}>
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
          <span className="eyebrow-mono">The Week in Punchlines</span>
          <h2
            style={{
              fontFamily: 'var(--font-serif)',
              fontStyle: 'italic',
              fontWeight: 600,
              fontSize: 28,
              marginTop: 4,
              color: '#1A1A1A',
              lineHeight: 1.05,
            }}
          >
            Your last {days.length === 1 ? 'morning' : `${days.length} mornings`}.
          </h2>
        </div>
        <span className="tag-flow">Recent archive</span>
      </div>
      <div
        style={{
          marginTop: 18,
          display: 'grid',
          // On mobile the 7-day strip becomes a horizontal-scroll rail with
          // fixed-width cells (each stays readable); desktop keeps equal columns.
          gridTemplateColumns: isMobile
            ? `repeat(${days.length}, 150px)`
            : `repeat(${days.length}, minmax(0, 1fr))`,
          gap: 0,
          borderTop: '1px solid #E9E8E7',
          overflowX: isMobile ? 'auto' : undefined,
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {days.map((d, i) => (
          <button
            key={d.key}
            type="button"
            style={{
              padding: '18px 14px',
              borderRight: i < days.length - 1 ? '1px solid #E9E8E7' : '0',
              background: d.bg,
              minHeight: 160,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              cursor: 'pointer',
              border: 0,
              textAlign: 'left',
              fontFamily: 'inherit',
              color: 'inherit',
            }}
          >
            <div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: '0.2em', color: '#52525B' }}>
                {d.d.toUpperCase()} · {d.date}
              </div>
              {d.thumbUrl && (
                <img
                  src={d.thumbUrl}
                  alt=""
                  style={{ width: '100%', height: 40, objectFit: 'cover', borderRadius: 6, marginTop: 10 }}
                />
              )}
              <div
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontStyle: 'italic',
                  fontSize: 15,
                  marginTop: 10,
                  lineHeight: 1.3,
                  color: '#1A1A1A',
                }}
              >
                "{d.t}"
              </div>
            </div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                letterSpacing: '0.18em',
                textTransform: 'uppercase',
                color: '#52525B',
                marginTop: 14,
              }}
            >
              {d.v}
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Top jokesters (left, 1fr) + Weekly special (right, 1.4fr).
// ──────────────────────────────────────────────────────────────────────────

function TopJokestersAndSpecial({
  featuredPack,
  jokesters: realJokesters,
  isMobile,
}: {
  featuredPack: ReturnType<typeof useFeaturedPack>['data']
  jokesters: unknown // adapter currently returns mock TopJokester[]; backend returns {results: TopJokesterDTO[]}
  isMobile?: boolean
}) {
  // Backend returns either {results: [...]} or [...] directly. Normalize.
  type Row = { id?: number; name: string; username?: string; punchlineCount?: number; punchline_count?: number; rank?: number; top_vibes?: { slug: string; label: string; icon: string }[] }
  let realList: Row[] = []
  if (Array.isArray(realJokesters)) {
    realList = realJokesters as Row[]
  } else if (realJokesters && typeof realJokesters === 'object' && 'results' in realJokesters) {
    realList = ((realJokesters as { results: Row[] }).results ?? [])
  }

  const palettes = [
    { avatarBg: '#6A1CF6', avatarFg: '#fff' },
    { avatarBg: '#CAFD00', avatarFg: '#3A4A00' },
    { avatarBg: '#FFC965', avatarFg: '#5F4200' },
    { avatarBg: '#1A1A1A', avatarFg: '#fff' },
    { avatarBg: '#1A1A1A', avatarFg: '#fff' },
  ]

  // Real leaderboard only — no fabricated fallback list.
  const jokesters = realList.slice(0, 5).map((j, i) => ({
    id: j.id,
    rank: j.rank ?? i + 1,
    name: j.name,
    // Backend uses `punchline_count`; legacy mock uses `punchlineCount` (camelCase).
    // It counts published jokes, so the unit is "jokes" (as on the creator profile).
    jokeCount: j.punchline_count ?? j.punchlineCount ?? 0,
    // Handle and top vibes, joined; empty parts are dropped (no "· —" placeholder).
    subtitle: [j.username ? `@${j.username}` : '', (j.top_vibes ?? []).slice(0, 2).map((v) => v.label).join(' · ')]
      .filter(Boolean)
      .join(' · '),
    avatarBg: palettes[i % palettes.length].avatarBg,
    avatarFg: palettes[i % palettes.length].avatarFg,
  }))

  // Real featured-pack joke previews for the Weekly Special (no invented snippets).
  const specialJokes = (featuredPack?.jokes ?? []).slice(0, 5).map((e) => e.joke.text)

  const hasJokesters = jokesters.length > 0

  // Nothing real to show → render nothing rather than fabricated content.
  if (!hasJokesters && !featuredPack) return null

  const gridCols = isMobile
    ? '1fr'
    : hasJokesters && featuredPack
    ? 'minmax(0, 1fr) minmax(0, 1.4fr)'
    : 'minmax(0, 1fr)'

  return (
    <div style={{ marginTop: 56, display: 'grid', gridTemplateColumns: gridCols, gap: isMobile ? 18 : 24 }}>
      {/* Top jokesters */}
      {hasJokesters && (
      <div style={{ padding: 28, background: '#fff', border: '1px solid #E9E8E7', borderRadius: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <span className="eyebrow-mono">Top jokesters · This week</span>
            <h3
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 800,
                fontSize: 22,
                marginTop: 4,
                letterSpacing: '-0.02em',
                color: '#1A1A1A',
              }}
            >
              {jokesters.length === 1 ? 'The one carrying us.' : `The ${numberWord(jokesters.length)} carrying us.`}
            </h3>
          </div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: '0.18em', color: '#52525B' }}>
            {weekRangeLabel()}
          </span>
        </div>
        <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column' }}>
          {jokesters.map((j, i) => (
            <JokesterRowShell
              key={j.rank}
              creatorId={j.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '12px 0',
                borderBottom: i < jokesters.length - 1 ? '1px solid #E9E8E7' : '0',
              }}
            >
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 900,
                  fontSize: 22,
                  color: i === 0 ? '#6A1CF6' : '#52525B',
                  width: 32,
                }}
              >
                #{j.rank}
              </div>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  background: j.avatarBg,
                  color: j.avatarFg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 900,
                  fontSize: 13,
                  flexShrink: 0,
                }}
              >
                {j.name.split(' ').map((s) => s[0]).join('')}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14 }}>{j.name}</div>
                {j.subtitle && (
                  <div
                    style={{
                      fontSize: 11,
                      color: '#52525B',
                      fontFamily: 'var(--font-mono)',
                      letterSpacing: '0.06em',
                    }}
                  >
                    {j.subtitle}
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 14 }}>{j.jokeCount}</div>
                <div
                  style={{
                    fontSize: 10,
                    color: '#52525B',
                    fontFamily: 'var(--font-mono)',
                    letterSpacing: '0.18em',
                    textTransform: 'uppercase',
                  }}
                >
                  {j.jokeCount === 1 ? 'joke' : 'jokes'}
                </div>
              </div>
            </JokesterRowShell>
          ))}
        </div>
      </div>
      )}

      {/* Weekly special */}
      {featuredPack && (
      <div
        style={{
          borderRadius: 22,
          overflow: 'hidden',
          background: 'linear-gradient(160deg, #FFE6B5 0%, #FFC965 100%)',
          color: '#5F4200',
          position: 'relative',
          display: 'grid',
          gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1fr) minmax(0, 1fr)',
        }}
      >
        <div
          style={{
            padding: isMobile ? 24 : 36,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            position: 'relative',
            zIndex: 1,
          }}
        >
          <div>
            <span className="tag-flow" style={{ background: '#5F4200', color: '#FFC965' }}>
              Weekly Special · Curated
            </span>
            <h2
              style={{
                marginTop: 14,
                color: '#5F4200',
                fontFamily: 'var(--font-display)',
                fontWeight: 800,
                fontSize: 36,
                lineHeight: 1.05,
                letterSpacing: '-0.02em',
              }}
            >
              {renderTitle(featuredPack.title)}
            </h2>
            <p style={{ marginTop: 10, fontSize: 14, color: '#5F4200', opacity: 0.85, maxWidth: 280 }}>
              {featuredPack.description}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
            <Link
              to={`/packs/${featuredPack.slug}`}
              style={{
                height: 44,
                padding: '0 24px',
                background: '#5F4200',
                color: '#FFC965',
                border: 0,
                borderRadius: 9999,
                fontFamily: 'var(--font-sans)',
                fontWeight: 700,
                fontSize: 14,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                textDecoration: 'none',
              }}
            >
              Read pack <ArrowRight size={14} />
            </Link>
            {/* "Save list" had no behaviour; hidden until packs can be saved (QA-009). */}
          </div>
        </div>
        <div
          style={{
            position: 'relative',
            padding: 24,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            justifyContent: 'center',
          }}
        >
          <div
            aria-hidden
            style={{
              position: 'absolute',
              top: -30,
              right: -30,
              width: 160,
              height: 160,
              borderRadius: '50%',
              background: 'rgba(255, 255, 255, 0.25)',
            }}
          />
          {specialJokes.map((t, i) => (
            <div
              key={i}
              style={{
                position: 'relative',
                padding: '10px 14px',
                background: 'rgba(255, 255, 255, 0.55)',
                border: '1px solid rgba(95, 66, 0, 0.18)',
                borderRadius: 12,
                fontFamily: 'var(--font-serif)',
                fontStyle: 'italic',
                fontSize: 13,
                color: '#5F4200',
                backdropFilter: 'blur(4px)',
              }}
            >
              <span
                style={{ fontFamily: 'var(--font-mono)', fontSize: 9, letterSpacing: '0.2em', opacity: 0.6, marginRight: 8 }}
              >
                {String(i + 1).padStart(2, '0')}
              </span>
              "{t}"
            </div>
          ))}
        </div>
      </div>
      )}
    </div>
  )
}

/** A leaderboard row: a link to the creator's profile when we know their id (UXR-014). */
function JokesterRowShell({ creatorId, style, children }: { creatorId?: number; style: React.CSSProperties; children: React.ReactNode }) {
  if (creatorId == null) return <div style={style}>{children}</div>
  return (
    <Link to={`/creators/${creatorId}`} style={{ ...style, color: 'inherit', textDecoration: 'none' }}>
      {children}
    </Link>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Stats row — "How you've been laughing" + "Themes you laugh at most" +
// "Test on a friend"
// ──────────────────────────────────────────────────────────────────────────

function StatsRow({
  tasteProfile,
}: {
  tasteProfile: ReturnType<typeof useTasteProfile>['data']
}) {
  // No taste profile yet → hide the whole section rather than invent numbers.
  if (!tasteProfile) return null

  // Combine themes + categories into a single pill cloud, biggest first.
  // Formats ("Setup → Punchline", "Video") are not themes: they get their own
  // line below the pills (COPY-009). Real data only — no fabricated fallback
  // pills. A theme and a category can share a name ("Puns"), so pills are
  // de-duplicated by label, keeping the larger count (the data rename is
  // tracked separately).
  const seenLabels = new Set<string>()
  const favouriteFormats = [...tasteProfile.top_formats].sort((a, b) => b.count - a.count).slice(0, 3)
  const themes = [
    ...tasteProfile.top_themes,
    ...tasteProfile.top_categories,
  ]
    .sort((a, b) => b.count - a.count)
    .filter((p) => {
      const key = p.label.trim().toLocaleLowerCase()
      if (seenLabels.has(key)) return false
      seenLabels.add(key)
      return true
    })
    .slice(0, 12)
    .map((p, i) => ({ t: p.label, s: p.count, big: i < 3 }))

  // Real 28-day reads sparkline. Only render bars when the real array is present.
  const barHeights = tasteProfile.daily_reads_28d?.length === 28 ? tasteProfile.daily_reads_28d : []
  const barMax = Math.max(1, ...barHeights)

  return (
    <div style={{ marginTop: 24, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
      {/* How you've been laughing */}
      <div
        style={{
          padding: 28,
          background: '#1A1A1A',
          color: '#fff',
          borderRadius: 22,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <span className="eyebrow-mono" style={{ color: '#CAFD00' }}>
          How you've been laughing
        </span>
        <h3
          style={{
            color: '#fff',
            marginTop: 6,
            fontSize: 22,
            fontFamily: 'var(--font-display)',
            fontWeight: 800,
            letterSpacing: '-0.02em',
          }}
        >
          This month, in numbers.
        </h3>
        <div style={{ marginTop: 20, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <StatCell value={String(tasteProfile?.jokes_read ?? '—')} label="JOKES READ" valueColor="#CAFD00" />
          <StatCell value={String(tasteProfile?.jokes_saved ?? '—')} label="SAVED" valueColor="#fff" />
          <StatCell
            value={tasteProfile?.peak_read_hour !== null && tasteProfile?.peak_read_hour !== undefined ? formatHour(tasteProfile.peak_read_hour) : '—'}
            label="PEAK READ"
            valueColor="#FFC965"
          />
          <StatCell value={tasteProfile?.top_vibe?.label ?? '—'} label="TOP VIBE" valueColor="#fff" />
        </div>
        {barHeights.length > 0 && (
          <>
            <div style={{ marginTop: 20, display: 'flex', gap: 3, alignItems: 'flex-end', height: 40 }}>
              {barHeights.map((h, i) => (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: `${(h * 100) / barMax}%`,
                    background: i >= 21 ? '#CAFD00' : 'rgba(202, 253, 0, 0.3)',
                    borderRadius: 1,
                  }}
                />
              ))}
            </div>
            <div
              style={{
                marginTop: 6,
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                letterSpacing: '0.18em',
                color: 'rgba(255, 255, 255, 0.6)',
              }}
            >
              {last28DaysLabel()}
            </div>
          </>
        )}
      </div>

      {/* What you laugh at most: the pills mix themes AND categories (Nerd,
          Dark, Dad…), so the heading must not call them all themes (COPY-009). */}
      <div style={{ padding: 28, background: '#fff', border: '1px solid #E9E8E7', borderRadius: 22 }}>
        <span className="eyebrow-mono">What you laugh at most</span>
        <h3
          style={{
            marginTop: 6,
            fontSize: 22,
            fontFamily: 'var(--font-display)',
            fontWeight: 800,
            letterSpacing: '-0.02em',
            color: '#1A1A1A',
          }}
        >
          Your taste, in pills.
        </h3>
        {themes.length === 0 && (
          <p style={{ marginTop: 14, fontSize: 14, color: '#52525B' }}>
            Read and save a few jokes and your taste will start showing up here.
          </p>
        )}
        <div style={{ marginTop: 18, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {themes.map((p, i) => {
            const isBig = !!p.big
            const palette = ['#6A1CF6', '#CAFD00', '#FFC965']
            const fgPalette = ['#fff', '#3A4A00', '#5F4200']
            const colorIndex = i % 3
            const bg = isBig ? palette[colorIndex] : '#FBFAF7'
            const fg = isBig ? fgPalette[colorIndex] : '#1A1A1A'
            return (
              <span
                key={`${p.t}-${i}`}
                style={{
                  height: isBig ? 38 : 30,
                  fontSize: isBig ? 14 : 12,
                  padding: isBig ? '0 16px' : '0 12px',
                  background: bg,
                  color: fg,
                  border: isBig ? 0 : '1px solid #E9E8E7',
                  borderRadius: 9999,
                  fontWeight: isBig ? 800 : 500,
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                {p.t}
                <span style={{ marginLeft: 6, fontFamily: 'var(--font-mono)', fontSize: 10 }}>{p.s}</span>
              </span>
            )
          })}
        </div>
        {favouriteFormats.length > 0 && (
          <p data-testid="favourite-formats" style={{ marginTop: 16, marginBottom: 0, fontSize: 14, lineHeight: 1.5, color: '#52525B' }}>
            <span style={{ fontWeight: 700, color: '#1A1A1A' }}>Favorite formats:</span>{' '}
            {favouriteFormats.map((f) => `${f.label} (${f.count})`).join(' · ')}
          </p>
        )}
        {/* "See full taste profile" had no behaviour and no page shows a fuller
            taste profile yet (/profile has none), so it is hidden (QA-009). */}
      </div>
    </div>
  )
}

function StatCell({ value, label, valueColor }: { value: string; label: string; valueColor: string }) {
  return (
    <div>
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 36, color: valueColor, lineHeight: 1 }}>
        {value}
      </div>
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 10,
          letterSpacing: '0.18em',
          color: 'rgba(255, 255, 255, 0.5)',
          marginTop: 4,
        }}
      >
        {label}
      </div>
    </div>
  )
}

function BrandQuoteFooter({ issueLabel, isMobile }: { issueLabel?: string; isMobile?: boolean }) {
  // Daily jokes rotate at midnight UTC; display the time in the reader's locale.
  const countdown = timeUntilDailyReset()
  const resetLocal = dailyResetLocalLabel()
  return (
    <div
      style={{
        marginTop: 56,
        padding: 'clamp(28px, 4vw, 48px) clamp(28px, 4vw, 56px)',
        borderRadius: 24,
        background: '#FBFAF7',
        border: '1px solid #E9E8E7',
        display: 'flex',
        alignItems: 'center',
        gap: isMobile ? 20 : 48,
        position: 'relative',
        overflow: 'hidden',
        flexWrap: 'wrap',
      }}
    >
      <div
        aria-hidden
        style={{
          fontFamily: 'var(--font-serif)',
          fontStyle: 'italic',
          fontSize: 96,
          lineHeight: 0.6,
          color: '#6A1CF6',
          opacity: 0.4,
        }}
      >
        “
      </div>
      {/* min(): at 320 the card's content box is under 280px, and a fixed
          280px floor pushed the quote past the card and the viewport. */}
      <div data-testid="brand-quote" style={{ flex: 1, minWidth: 'min(280px, 100%)' }}>
        <div
          style={{
            fontFamily: 'var(--font-serif)',
            fontStyle: 'italic',
            fontSize: 'clamp(1.25rem, 2.2vw, 1.75rem)',
            lineHeight: 1.3,
            color: '#1A1A1A',
            letterSpacing: '-0.005em',
          }}
        >
          Comedy is the gentlest way of telling the truth. JokesFor is a calendar of small truths —{' '}
          <em style={{ color: '#6A1CF6' }}>one per morning,</em> dressed as punchlines.
        </div>
        <div
          style={{
            marginTop: 18,
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            color: '#52525B',
          }}
        >
          The JokesFor Editors{issueLabel ? ` · ${issueLabel}` : ''}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 180 }}>
        <span className="eyebrow-mono">Next joke at {resetLocal}</span>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 48, color: '#1A1A1A', lineHeight: 0.95 }}>
          {countdown.h}h
          <br />
          <span style={{ color: '#6A1CF6' }}>{countdown.m}m</span>
        </div>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: '0.2em', color: '#52525B' }}>
          UNTIL THE NEXT ONE
        </div>
      </div>
    </div>
  )
}

// Button styles for .btn-flow-* live in FlowAppShell so they're available
// wherever FlowAppShell renders.

// ──────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────

/**
 * The issue date of today's joke (the server's UTC day) when known, so the
 * dateline agrees with the joke of the day and the archive (COPY-017: the
 * dateline said "Thursday, Dec 3" in +04 while the joke and archive were
 * Dec 2's). Falls back to the local date while the joke loads.
 */
function formatDateline(issueDate?: string) {
  const opts: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'short', day: 'numeric' }
  if (issueDate && /^\d{4}-\d{2}-\d{2}$/.test(issueDate)) {
    return new Date(`${issueDate}T12:00:00Z`).toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' })
  }
  return new Date().toLocaleDateString('en-US', opts)
}

function greetingTime() {
  const h = new Date().getHours()
  if (h < 12) return 'morning'
  if (h < 18) return 'afternoon'
  return 'evening'
}

const STREAK_STATUS_LABEL: Record<string, string> = {
  read: 'read',
  frozen: 'frozen (streak freeze used)',
  missed: 'missed',
  pending: 'not read yet',
}

/** Screen-reader label for one streak-rail day, e.g. "Dec 2: read". */
function streakCellLabel(cell: { date?: string; status: string }): string {
  const status = STREAK_STATUS_LABEL[cell.status] ?? cell.status
  if (!cell.date) return status
  // A bare YYYY-MM-DD is a calendar day: parse it as local midnight, not UTC.
  const d = new Date(`${cell.date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return status
  return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}: ${status}`
}

/** "1 day" / "3 days". */
function plural(n: number, unit: string): string {
  return `${n} ${n === 1 ? unit : `${unit}s`}`
}

/** Small counts as words ("The four carrying us."); larger ones as digits. */
function numberWord(n: number): string {
  return ['zero', 'one', 'two', 'three', 'four', 'five'][n] ?? String(n)
}

/** Map a format slug to a human label. */
function formatLabel(slug: string): string {
  const map: Record<string, string> = {
    setup: 'Setup → Punchline',
    'setup-punchline': 'Setup → Punchline',
    setup_punchline: 'Setup → Punchline',
    oneliner: 'One-liner',
    one_liner: 'One-liner',
    'one-liner': 'One-liner',
    observ: 'Observational',
    observational: 'Observational',
    anti: 'Anti-joke',
    anti_joke: 'Anti-joke',
    'anti-joke': 'Anti-joke',
    knock: 'Knock-knock',
    knock_knock: 'Knock-knock',
    'knock-knock': 'Knock-knock',
    story: 'Story',
  }
  return map[slug.toLowerCase()] ?? slug
}

/** Format hour 0-23 as "9 AM" / "10 PM" */
function formatHour(h: number): string {
  if (h === 0) return '12 AM'
  if (h === 12) return '12 PM'
  if (h < 12) return `${h} AM`
  return `${h - 12} PM`
}

/** Wrap the last word of a pack title in a `wink` italic for the brand pattern. */
function renderTitle(title: string) {
  const words = title.split(' ')
  if (words.length < 2) return title
  const last = words[words.length - 1]
  const prefix = words.slice(0, -1).join(' ')
  return (
    <>
      {prefix} <em className="wink" style={{ color: '#5F4200' }}>{last}</em>
    </>
  )
}

/** Real "this week" range label, e.g. "FEB 06 → 12", from the last 7 days. */
function weekRangeLabel(): string {
  const end = new Date()
  const start = new Date()
  start.setDate(end.getDate() - 6)
  const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }).toUpperCase()
  return `${fmt(start)} → ${end.toLocaleDateString('en-US', { day: '2-digit' })}`
}

/** Real 28-day window label for the reads sparkline, e.g. "JAN 16 — FEB 12". */
function last28DaysLabel(): string {
  const end = new Date()
  const start = new Date()
  start.setDate(end.getDate() - 27)
  const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' }).toUpperCase()
  return `${fmt(start)} ────────── ${fmt(end)}`
}
