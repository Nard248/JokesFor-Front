import { useContext, useRef, useState } from 'react'
import { Bookmark, BookmarkCheck, Share2 } from 'lucide-react'
import { useReactToJoke, useReactions } from '@/features/reactions'
import { useSaveJoke, useSavedJokeIndex, useUnsaveJoke } from '@/features/saved-jokes'
import { ToastContext, type ToastVariant } from '@/components/ui/toast'
import { useImpression, useDwell, recordShare } from '@/features/telemetry'
import { useAuth } from '@/features/auth'
import { trackReveal, type TelemetrySource } from '@/lib/telemetry'
import { type ReactionSlug } from '@/lib/api'
import { jokeShareUrl } from '@/lib/seo'
import { JokeRenderer } from './JokeRenderer'
import { JokeProvenanceBadges } from './JokeProvenanceBadges'
import { SignUpPrompt, type SignUpPromptAction } from './SignUpPrompt'
import { SKIN, FORMAT_LABEL, tagToneFor } from './jokeFormats'
import type { FlowJokeData } from './flowJokeData'

// Type-only re-exports so existing importers don't break.
export type { FlowJokeFormat } from './jokeFormats'
export type { FlowJokeData } from './flowJokeData'

/**
 * FlowJokeCard — format-aware joke card for the redesign.
 *
 * Seven format rhythms (per Docs/JokesFor/parts/flow.jsx):
 *  - setup     : white card; setup → blurred punch; tap to reveal (signature)
 *  - oneliner  : LIME card; single big display headline
 *  - observ    : white card; serif italic with giant decorative quote
 *  - anti      : BLACK card; "* That's it. That's the joke." footnote
 *  - knock     : white card; chat bubbles; tap to advance one line
 *  - story     : AMBER card; serif body with "📖 N min read" tag
 *  - image     : white card; setup → blurred media carousel; tap to reveal
 *
 * Each format keeps a consistent header (FormatBadge + Theme · Category) and
 * footer (laughs/saves stats + Save/Share buttons), but the body is rhythm-
 * specific.
 *
 * This is parallel to the existing src/components/JokeCard.tsx — that one
 * stays untouched for HomePage/SearchPage/etc. consumers. When the redesign
 * is approved, we'll consolidate.
 */

interface FlowJokeCardProps {
  joke: FlowJokeData
  big?: boolean
  className?: string
  /** Telemetry surface this card is rendered on. When provided (and the joke
   * has a numeric backend id) the card logs a real impression once it's seen
   * and a real reveal when the punchline is uncovered. */
  source?: TelemetrySource
  /** Hide the reaction row and Save/Share footer when the page around the
   * card already offers them (the joke page hero). */
  hideActions?: boolean
  /** Load the signed-in reader's reaction and the counts on mount, so a short,
   * fixed list (a pack: 10 cards) shows them after a reload. Long feeds keep
   * the default lazy load (one request per card would be ~30 per page). */
  loadReactions?: boolean
}

/** Formats whose payoff starts hidden behind a tap-to-reveal. */
const REVEAL_FORMATS = new Set<string>(['setup', 'image', 'video', 'audio'])

export function FlowJokeCard({ joke, big = false, className, source, hideActions = false, loadReactions = false }: FlowJokeCardProps) {
  const skin = SKIN[joke.fmt] ?? SKIN.setup
  const saveJoke = useSaveJoke()
  const unsaveJoke = useUnsaveJoke()
  const { isAuthenticated } = useAuth()
  // Signed-out react/save opens a sign-up prompt instead of a request that 401s.
  const [prompt, setPrompt] = useState<SignUpPromptAction | null>(null)
  // Optional: cards also render in places without a ToastProvider (tests, previews).
  const toastCtx = useContext(ToastContext)
  const notify = (message: string, variant: ToastVariant) => toastCtx?.toast({ message, variant })

  const numericId = typeof joke.id === 'number' ? joke.id : undefined

  // Saved state comes from the server (one shared index for every card), so it
  // survives a reload. A tap shows its result at once; the optimistic value is
  // dropped as soon as the server answer it was based on changes.
  const savedIndex = useSavedJokeIndex(isAuthenticated && numericId !== undefined && !hideActions)
  const savedRowId = numericId !== undefined ? savedIndex.data?.[numericId] : undefined
  const [optimistic, setOptimistic] = useState<{ saved: boolean; basis: number | undefined } | null>(null)
  // A save whose answer has not arrived yet, and an unsave tapped meanwhile.
  const saveInFlight = useRef(false)
  const queuedUnsave = useRef(false)
  const saved = optimistic && optimistic.basis === savedRowId ? optimistic.saved : savedRowId !== undefined
  const telemetryId = source ? numericId : undefined

  // Respect server-withheld content; reading has no subscription quota.
  const locked = !!joke.isLocked
  // Impression: fire once when ≥50% visible for ~1s (no-op without a real id
  // or telemetry source; gating lives in the telemetry client).
  const impressionRef = useImpression<HTMLElement>(telemetryId, source ?? 'other')
  // Dwell: read-time per card, sharing the same root element ref. Story cards
  // can overflow, so leave scroll tracking on (no-op when content fits).
  useDwell<HTMLElement>(telemetryId, source ?? 'other', { ref: impressionRef })

  // Taps on the body that still reveal or advance something must not follow an
  // enclosing detail <Link>: setup/media cards need one reveal tap, knock-knock
  // cards one tap per hidden line. Once everything is shown, a tap navigates.
  const [payoffShown, setPayoffShown] = useState(() => locked || !REVEAL_FORMATS.has(joke.fmt))
  const [knockTapsLeft, setKnockTapsLeft] = useState(() =>
    !locked && joke.fmt === 'knock' ? Math.max((joke.lines?.length ?? 0) - 1, 0) : 0,
  )

  const handleBodyClickCapture = (e: React.MouseEvent) => {
    if (joke.fmt === 'knock') {
      if (knockTapsLeft > 0) {
        e.preventDefault()
        setKnockTapsLeft((n) => n - 1)
      }
      return
    }
    if (!payoffShown) e.preventDefault()
  }

  // A revealed audio/video player is a control: a tap on it plays or pauses,
  // it must not follow a parent Link (React Router and the native <a> both
  // skip a default-prevented click). Verified in WebKit: playback still starts.
  const handleBodyClick = (e: React.MouseEvent) => {
    if (e.target instanceof Element && e.target.closest('video, audio')) e.preventDefault()
  }

  const handleSave = (e: React.MouseEvent) => {
    // A tap on Save must neither bubble to nor trigger an enclosing detail Link.
    e.preventDefault()
    e.stopPropagation()
    if (!isAuthenticated) {
      setPrompt('save')
      return
    }
    // Previews/mock cards carry string ids — there is no real joke to save.
    if (numericId === undefined) return
    if (saved) {
      if (savedRowId === undefined) {
        // The save is still in flight, so the row to remove is not known yet.
        // Show the unsave now and send it once the save answers (QA r1a: the
        // tap used to be dropped and the joke stayed saved).
        if (!saveInFlight.current) return
        queuedUnsave.current = true
        setOptimistic({ saved: false, basis: undefined })
        return
      }
      removeRow(savedRowId)
      return
    }
    if (saveInFlight.current) {
      // Tapped Save again before the first save answered: keep that save.
      queuedUnsave.current = false
      setOptimistic({ saved: true, basis: undefined })
      return
    }
    saveInFlight.current = true
    setOptimistic({ saved: true, basis: savedRowId })
    saveJoke.mutate(
      { jokeId: numericId },
      {
        onSuccess: (row) => {
          saveInFlight.current = false
          if (!queuedUnsave.current) return
          queuedUnsave.current = false
          if (row) removeRow(row.id)
          else setOptimistic(null)
        },
        onError: () => {
          saveInFlight.current = false
          queuedUnsave.current = false
          setOptimistic(null)
          notify("Couldn't save that joke. Please try again.", 'error')
        },
      },
    )
  }

  const removeRow = (rowId: number) => {
    setOptimistic({ saved: false, basis: rowId })
    unsaveJoke.mutate(rowId, {
      onSuccess: () => notify('Removed from Saved.', 'default'),
      onError: () => {
        setOptimistic(null)
        notify("Couldn't remove that joke. Please try again.", 'error')
      },
    })
  }

  const handleReveal = () => {
    if (joke.fmt !== 'knock') setPayoffShown(true)
    if (locked || numericId === undefined) return
    if (isAuthenticated && source) trackReveal(numericId, source)
  }

  const handleShare = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const url = numericId !== undefined ? jokeShareUrl(numericId) : ''
    // Withheld payoffs are never copied: a locked card shares its setup at most.
    const text = !locked && joke.setup && joke.punch ? `${joke.setup} ${joke.punch}` : (locked ? joke.setup : joke.text) ?? ''
    const payload = url || text
    if (!payload) return
    const canShareNatively = !!url && typeof navigator.share === 'function'
    // Share signal for creator analytics, recorded on the tap (fire-and-forget).
    if (numericId !== undefined) recordShare(numericId, canShareNatively ? 'other' : 'copy')
    // Phones get the native share sheet; elsewhere (or if it fails) copy the link.
    if (canShareNatively) {
      try {
        await navigator.share({ url, title: 'A joke on JokesFor' })
        return
      } catch (err) {
        if ((err as { name?: string } | null)?.name === 'AbortError') return // the reader closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(payload)
      notify(url ? 'Link copied to clipboard.' : 'Copied to clipboard.', 'success')
    } catch {
      notify("Couldn't copy the link.", 'error')
    }
  }

  // "Puns" can be both the theme and the category: name it once.
  const catLabel =
    joke.catLabel && joke.catLabel.trim().toLowerCase() !== joke.themeLabel?.trim().toLowerCase() ? joke.catLabel : undefined

  const isAnti = joke.fmt === 'anti'
  const mutedFg = isAnti ? 'rgba(255,255,255,0.6)' : '#52525B'
  const ghostBg = isAnti ? 'rgba(255,255,255,0.08)' : 'transparent'
  const ghostBorder = isAnti ? 'rgba(255,255,255,0.18)' : '#E9E8E7'
  const ghostFg = isAnti ? '#fff' : '#1A1A1A'

  return (
    <article
      ref={impressionRef}
      lang={joke.language}
      className={className}
      style={{
        background: skin.bg,
        color: skin.fg,
        border: skin.border,
        borderRadius: 18,
        padding: big ? 28 : 18,
        position: 'relative',
        overflow: 'hidden',
        transition: 'box-shadow 0.2s ease, transform 0.2s ease',
      }}
    >
      {/* Header: format badge + theme · category */}
      <header lang="en" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span className={`tag-flow ${tagToneFor(joke.fmt)}`}>{FORMAT_LABEL[joke.fmt]}</span>
        {(joke.themeLabel || catLabel) && (
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10,
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: mutedFg,
              display: 'inline-flex',
              gap: 6,
              alignItems: 'center',
            }}
          >
            {joke.themeLabel && <span>{joke.themeLabel}</span>}
            {joke.themeLabel && catLabel && <span>·</span>}
            {catLabel && <span>{catLabel}</span>}
          </span>
        )}
      </header>

      {/* Language / origin / AI-generated badges (English chrome; the language
          badge carries its own lang). Renders nothing for plain English jokes. */}
      <JokeProvenanceBadges provenance={joke.provenance} style={{ marginTop: 10 }} />

      {/* Body: format-specific — delegates to JokeRenderer (interactive reader defaults).
          The capture handler keeps reveal/advance taps from following a parent Link. */}
      <div onClickCapture={handleBodyClickCapture} onClick={handleBodyClick}>
      <JokeRenderer
        payload={{
          format: joke.fmt,
          text: joke.text ?? '',
          setup: joke.setup ?? '',
          punchline: joke.punch ?? '',
          lines: joke.lines ?? null,
          media: joke.media ?? null,
        }}
        big={big}
        read={joke.read}
        onReveal={handleReveal}
        locked={locked}
        watchMeta={telemetryId !== undefined && source ? { jokeId: telemetryId, source } : undefined}
      />
      </div>

      {/* Reaction row: only for real jokes with numeric IDs (skip previews/mocks). */}
      {!hideActions && typeof joke.id === 'number' && (
        <ReactionRow
          jokeId={joke.id}
          isAnti={isAnti}
          divider={skin.divider}
          onSignedOut={isAuthenticated ? undefined : () => setPrompt('react')}
          load={loadReactions && isAuthenticated}
        />
      )}

      {/* Footer: actions. Engagement stat literals were removed — the card has
          no real per-joke laugh/save counts yet, so showing them would be fake.
          The reaction row above shows the real counts. */}
      {!hideActions && (
      <footer lang="en"
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          alignItems: 'center',
          marginTop: 14,
          paddingTop: 12,
          borderTop: `1px solid ${skin.divider}`,
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            onClick={handleSave}
            aria-pressed={saved}
            // 32px pill, 44px hit area on touch devices (see .tap44 in index.css).
            className="tap44"
            style={{
              height: 32,
              padding: '0 12px',
              fontSize: 12,
              fontFamily: 'inherit',
              fontWeight: 700,
              borderRadius: 9999,
              background: saved ? '#1A1A1A' : ghostBg,
              color: saved ? '#CAFD00' : ghostFg,
              border: saved ? 'none' : `1px solid ${ghostBorder}`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
              transition: 'background 0.12s ease',
            }}
          >
            {saved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
            {saved ? 'Saved' : 'Save'}
          </button>
          <button
            type="button"
            aria-label="Share joke"
            onClick={(e) => { void handleShare(e) }}
            className="tap44"
            style={{
              height: 32,
              width: 32,
              fontFamily: 'inherit',
              borderRadius: 9999,
              background: ghostBg,
              color: ghostFg,
              border: `1px solid ${ghostBorder}`,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <Share2 size={14} />
          </button>
        </div>
      </footer>
      )}
      {prompt && <SignUpPrompt action={prompt} onClose={() => setPrompt(null)} />}
    </article>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// ReactionRow — 4 emoji reactions per P4. Toggles via /jokes/{id}/react/.
// ──────────────────────────────────────────────────────────────────────────

const REACTIONS: { slug: ReactionSlug; emoji: string; label: string }[] = [
  { slug: 'lol', emoji: '😂', label: 'LOL' },
  { slug: 'crying', emoji: '🤣', label: 'Dying' },
  { slug: 'hmm', emoji: '🤔', label: 'Hmm' },
  { slug: 'eyeroll', emoji: '🙄', label: 'Eyeroll' },
]

function ReactionRow({ jokeId, isAnti, divider, onSignedOut, load = false }: {
  jokeId: number
  isAnti: boolean
  divider: string
  /** Fetch the reaction state on mount instead of only after a tap. */
  load?: boolean
  /** Set when the reader is signed out: a tap calls it instead of reacting. */
  onSignedOut?: () => void
}) {
  // Lazy by default (long feeds); `load` fetches on mount for short lists.
  const { data: reactions } = useReactions(jokeId, load)
  const reactMutation = useReactToJoke(jokeId)
  const [optimistic, setOptimistic] = useState<ReactionSlug | null>(null)

  const myReaction = optimistic !== null ? optimistic : reactions?.my_reaction ?? null
  const counts = reactions?.counts

  const handleReact = (slug: ReactionSlug) => {
    if (onSignedOut) {
      onSignedOut()
      return
    }
    setOptimistic(slug === myReaction ? null : slug)
    reactMutation.mutate(slug, {
      onSettled: () => setOptimistic(null),
    })
  }

  const baseColor = isAnti ? 'rgba(255,255,255,0.7)' : '#52525B'

  return (
    <div
      lang="en"
      style={{
        marginTop: 12,
        paddingTop: 10,
        borderTop: `1px solid ${divider}`,
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
      }}
    >
      {REACTIONS.map((r) => {
        const active = myReaction === r.slug
        const count = counts?.[r.slug] ?? 0
        return (
          <button
            key={r.slug}
            type="button"
            onClick={(e) => {
              // Never follow an enclosing detail Link from a reaction tap.
              e.preventDefault()
              e.stopPropagation()
              handleReact(r.slug)
            }}
            aria-pressed={active}
            // The visible count is part of the name (label-in-name, WCAG 2.5.3).
            aria-label={count > 0 ? `${r.label}, ${formatCount(count)}` : r.label}
            // 28px pill, 44px hit area on touch devices (see .tap44 in index.css).
            className="tap44"
            style={{
              height: 28,
              padding: '0 10px',
              borderRadius: 9999,
              background: active ? '#6A1CF6' : 'transparent',
              color: active ? '#fff' : baseColor,
              border: `1px solid ${active ? '#6A1CF6' : isAnti ? 'rgba(255,255,255,0.18)' : '#E9E8E7'}`,
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              transition: 'background 0.12s ease, color 0.12s ease',
            }}
          >
            <span style={{ fontSize: 14 }}>{r.emoji}</span>
            {count > 0 && <span style={{ fontWeight: 500, opacity: 0.8 }}>{formatCount(count)}</span>}
          </button>
        )
      })}
    </div>
  )
}

function formatCount(n: number): string {
  if (n < 1000) return String(n)
  if (n < 10_000) return `${(n / 1000).toFixed(1)}K`
  return `${Math.round(n / 1000)}K`
}
