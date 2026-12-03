import { useRef, useState } from 'react'
import { Sparkles, Music } from 'lucide-react'
import type { JokeMediaItem } from '@/lib/api'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useWatchTracking } from '@/features/telemetry/useWatchTracking'
import type { TelemetrySource } from '@/lib/telemetry'
import { SKIN, type FlowJokeFormat, type SkinSpec } from './jokeFormats'

// Type-only re-export so existing importers keep working.
export type { FlowJokeFormat, SkinSpec } from './jokeFormats'

/** The canonical render payload — identical shape the editor preview and the card both build. */
export interface JokePayload {
  format: FlowJokeFormat
  text: string
  setup: string
  punchline: string
  lines: string[] | null
  /** Rich-media attachments for `format: 'image' | 'video' | 'audio'`. Null for text-only formats. */
  media: JokeMediaItem[] | null
}

interface JokeRendererProps {
  payload: JokePayload
  big?: boolean
  /** Force the punchline/all-knock-lines visible. Editor preview passes true. */
  revealed?: boolean
  /** When false, disables tap-to-reveal and knock step-through (preview mode). */
  interactive?: boolean
  /** Story reading-time label (e.g. "2 min"). Optional. */
  read?: string
  className?: string
  /** Fired once when the user reveals the payoff (setup→punchline tap, or the
   * knock-knock chain reaching its final line). Used for real reveal telemetry. */
  onReveal?: () => void
  /** Withheld content is never rendered or revealed. Reading itself is free. */
  locked?: boolean
  /**
   * Wave-2: real watch-time telemetry for the video/audio branches, via
   * `useWatchTracking`. Only `FlowJokeCard` supplies this (it already knows
   * the numeric joke id + telemetry source); the editor `PreviewPane` and
   * other bespoke render paths omit it, so the hook stays a no-op there —
   * this keeps `JokeRenderer` itself router- and telemetry-context-free.
   */
  watchMeta?: { jokeId: number; source: TelemetrySource }
}

/** Redacted filler shown under the blur when the payoff has been stripped. */
const LOCKED_FILL = '████ ███████ ██ ████ ████████ ███'

/**
 * VIS-015: line-heights for joke text. Multi-line reading text (setups,
 * observational bits) sits in the 1.4–1.6 body range; the big display lines
 * (punchlines, one-liners) stay tight but never below 1.15 so wrapped lines
 * do not collide. Story text already reads at 1.55.
 */
const READING_LINE_HEIGHT = 1.45
const DISPLAY_LINE_HEIGHT = 1.15

/** Fixed height (px) for the audio placeholder/player card — no aspect-ratio, there are no visual dims. */
const AUDIO_CARD_HEIGHT = 88

/** Format `duration_ms` as `m:ss` (e.g. 37_000 → '0:37'). Null for missing/invalid input. */
function formatDuration(ms: number | null | undefined): string | null {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return null
  const totalSeconds = Math.round(ms / 1000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** Small pill overlay showing a media item's duration, bottom-right of the aspect box. */
function DurationChip({ label }: { label: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        right: 8,
        bottom: 8,
        padding: '2px 8px',
        borderRadius: 9999,
        background: 'rgba(0,0,0,0.65)',
        color: '#fff',
        fontFamily: 'var(--font-mono)',
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: '0.02em',
      }}
    >
      {label}
    </div>
  )
}

/**
 * The keyboard-operable reveal / advance control (A11Y-001). The surrounding
 * body stays tappable anywhere for pointer users; this real `<button>` is the
 * focusable equivalent, so Tab + Enter/Space reveals the payoff or steps a
 * knock-knock chain. `preventDefault()` stops an enclosing `<Link>` from
 * navigating on the same click; the body handler skips clicks that start on
 * this button (`data-reveal-cue`) so a button press fires the reveal exactly
 * once.
 */
function RevealCue({
  label, onActivate, style,
}: {
  label: string
  onActivate: () => void
  style?: React.CSSProperties
}) {
  return (
    <button
      type="button"
      data-reveal-cue=""
      lang="en"
      className="eyebrow-mono tap44"
      onClick={(e) => {
        e.preventDefault()
        const cue = e.currentTarget
        const body = cue.parentElement
        onActivate()
        // The cue unmounts once the punchline (or the last knock line) shows.
        // Keep keyboard and screen-reader users in place: move focus to the
        // joke body they just revealed instead of letting it fall to <body>.
        requestAnimationFrame(() => {
          if (!body || cue.isConnected || !body.isConnected) return
          if (!body.hasAttribute('tabindex')) body.setAttribute('tabindex', '-1')
          body.focus({ preventScroll: true })
        })
      }}
      style={{
        marginTop: 14,
        minHeight: 24,
        padding: 0,
        display: 'inline-flex',
        alignItems: 'center',
        background: 'none',
        border: 'none',
        color: '#6A1CF6',
        cursor: 'pointer',
        textAlign: 'left',
        ...style,
      }}
    >
      {label}
      <span aria-hidden="true">&nbsp;→</span>
    </button>
  )
}

/**
 * Pure, format-aware joke body renderer. Single source of rendering truth shared by
 * FlowJokeCard (reader) and the creator editor PreviewPane (always-revealed preview).
 */
export function JokeRenderer({
  payload, big = false, revealed: revealedProp, interactive = true, read, className, onReveal,
  locked = false, watchMeta,
}: JokeRendererProps) {
  const { format: fmt } = payload
  const skin = SKIN[fmt] ?? SKIN.setup
  // setup/image/video/audio are all reveal-gated (blur-and-tap) formats — they
  // must start unrevealed. Every other format has nothing to hide.
  const [localRevealed, setLocalRevealed] = useState(
    fmt !== 'setup' && fmt !== 'image' && fmt !== 'video' && fmt !== 'audio',
  )
  const [knockStep, setKnockStep] = useState(0)
  const [carouselIndex, setCarouselIndex] = useState(0)
  // Called unconditionally (hooks rule) even though only the video branch's
  // is_gif path consumes it — mirrors the other top-level state hooks above.
  const prefersReducedMotion = usePrefersReducedMotion()
  // Computed up-front (rather than after the `locked` early return below) so
  // it's available to the watch-tracking wiring, which — like every hook
  // here — must be called unconditionally regardless of format/lock state.
  const revealed = revealedProp ?? localRevealed

  // Wave-2: video/audio are mutually exclusive per format instance, but hooks
  // must be called unconditionally, so both refs + hook calls always exist.
  // `useWatchTracking` only receives a real jokeId/source once the payoff is
  // revealed and unlocked AND the format matches — there's no player to
  // observe otherwise, and passing `undefined` until then is also what
  // re-triggers the hook's effect at the exact render where the media
  // element mounts.
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const trackVideo = !locked && revealed && fmt === 'video'
  const trackAudio = !locked && revealed && fmt === 'audio'
  useWatchTracking(videoRef, trackVideo ? watchMeta?.jokeId : undefined, trackVideo ? watchMeta?.source : undefined)
  useWatchTracking(audioRef, trackAudio ? watchMeta?.jokeId : undefined, trackAudio ? watchMeta?.source : undefined)

  // Paywall: a locked payoff short-circuits every format's interactive path, so
  // the reveal handlers (and onReveal telemetry) can never fire for it.
  if (locked) {
    return <LockedBody payload={payload} skin={skin} big={big} className={className} />
  }

  const lines = payload.lines ?? []
  const visibleKnock = interactive ? lines.slice(0, knockStep + 1) : lines

  // Reveal the setup→punchline payoff and fire the reveal callback once.
  const revealSetup = () => {
    setLocalRevealed(true)
    onReveal?.()
  }

  // Pointer tap anywhere on the body. A click that came from the RevealCue
  // button is handled there, so skip it. Do not key this on defaultPrevented:
  // an enclosing card (FlowJokeCard) prevents the default of reveal taps in its
  // capture phase so they never follow its detail link, and the body must still
  // reveal on that tap.
  const onBodyClick = (enabled: boolean, action: () => void) => (e: React.MouseEvent) => {
    if (!enabled) return
    if (e.target instanceof Element && e.target.closest('[data-reveal-cue]')) return
    e.preventDefault()
    action()
  }

  // Advance the knock-knock chain; fire the reveal callback when the last
  // line (the payoff) becomes visible.
  const advanceKnock = () => {
    setKnockStep((s) => {
      const next = Math.min(s + 1, lines.length - 1)
      if (next === lines.length - 1 && s !== next) onReveal?.()
      return next
    })
  }

  if (fmt === 'setup') {
    const titleSize = big ? 24 : 16
    const punchSize = big ? 44 : 22
    const canReveal = interactive && !revealed
    return (
      <div className={className} onClick={onBodyClick(canReveal, revealSetup)} style={{ cursor: canReveal ? 'pointer' : 'default' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: titleSize, color: skin.fg, lineHeight: READING_LINE_HEIGHT, marginTop: 14 }}>
          {payload.setup}
        </div>
        {/* Hidden from assistive tech until revealed: otherwise a card link's
            accessible name already reads the punchline next to "Reveal punchline". */}
        <div className={`punch-blur ${revealed ? 'is-revealed' : ''}`} aria-hidden={revealed ? undefined : true}
          style={{ marginTop: 12, fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: punchSize, letterSpacing: '-0.02em', color: skin.fg, lineHeight: DISPLAY_LINE_HEIGHT }}>
          {payload.punchline}
        </div>
        {canReveal && <RevealCue label="Reveal punchline" onActivate={revealSetup} />}
      </div>
    )
  }

  if (fmt === 'oneliner') {
    const sz = big ? 38 : 22
    return (
      <div className={className} style={{ marginTop: 14, fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: sz, letterSpacing: '-0.02em', color: skin.fg, lineHeight: DISPLAY_LINE_HEIGHT, textWrap: 'balance' as const }}>
        {payload.text}
      </div>
    )
  }

  if (fmt === 'observ') {
    const sz = big ? 26 : 18
    return (
      <div className={className} style={{ marginTop: 14, position: 'relative' }}>
        <span aria-hidden style={{ position: 'absolute', top: -12, left: -6, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontSize: 60, lineHeight: 1, color: '#6A1CF6', opacity: 0.35 }}>"</span>
        <div style={{ paddingLeft: 24, fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 500, fontSize: sz, color: skin.fg, lineHeight: READING_LINE_HEIGHT, textWrap: 'balance' as const }}>
          {payload.text}
        </div>
      </div>
    )
  }

  if (fmt === 'anti') {
    const sz = big ? 30 : 20
    return (
      <div className={className} style={{ marginTop: 14 }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 500, fontSize: big ? 17 : 13, color: 'rgba(255,255,255,0.7)', lineHeight: READING_LINE_HEIGHT }}>{payload.setup}</div>
        <div style={{ marginTop: 10, fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: sz, letterSpacing: '-0.02em', color: '#fff', lineHeight: DISPLAY_LINE_HEIGHT }}>{payload.punchline}</div>
        <div lang="en" style={{ marginTop: 12, fontFamily: 'var(--font-mono)', fontSize: 10, letterSpacing: '0.22em', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase' }}>* That's it. That's the joke.</div>
      </div>
    )
  }

  if (fmt === 'knock') {
    const canAdvance = interactive && knockStep < lines.length - 1
    return (
      <div className={className} onClick={onBodyClick(canAdvance, advanceKnock)}
        style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 6, cursor: canAdvance ? 'pointer' : 'default' }}>
        {visibleKnock.map((l, i) => (
          <div key={i} style={{ alignSelf: i % 2 === 0 ? 'flex-start' : 'flex-end', maxWidth: '82%', padding: '7px 11px', borderRadius: 13, background: i % 2 === 0 ? '#F2E9FF' : '#1A1A1A', color: i % 2 === 0 ? '#6A1CF6' : '#fff', fontSize: 13, fontFamily: 'var(--font-display)', fontWeight: i === lines.length - 1 ? 800 : 600 }}>
            {l}
          </div>
        ))}
        {canAdvance && (
          <RevealCue
            label={`Next line (${knockStep + 2} of ${lines.length})`}
            onActivate={advanceKnock}
            style={{ marginTop: 6, alignSelf: 'flex-start' }}
          />
        )}
      </div>
    )
  }

  if (fmt === 'story') {
    return (
      <div className={className} style={{ marginTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <span lang="en" className="tag-flow" style={{ background: '#5F4200', color: '#FFC965' }}>
            <Sparkles size={10} style={{ marginRight: 4 }} />{read ?? '30 sec read'}
          </span>
        </div>
        <div style={{ fontFamily: 'var(--font-serif)', fontWeight: 400, fontSize: big ? 17 : 14, color: skin.fg, lineHeight: 1.55, textWrap: 'pretty' as const }}>
          {payload.text}
        </div>
      </div>
    )
  }

  if (fmt === 'image') {
    const media = payload.media ?? []
    const first = media[0]
    const ratio = first?.width && first?.height ? `${first.width} / ${first.height}` : '4 / 3'
    const canReveal = interactive && !revealed
    const titleSize = big ? 24 : 16
    const onCarouselScroll = (e: React.UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget
      if (el.clientWidth > 0) {
        setCarouselIndex(Math.round(el.scrollLeft / el.clientWidth))
      }
    }
    return (
      <div className={className} onClick={onBodyClick(canReveal, revealSetup)} style={{ cursor: canReveal ? 'pointer' : 'default' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: titleSize, color: skin.fg, lineHeight: READING_LINE_HEIGHT, marginTop: 14 }}>
          {payload.setup}
        </div>
        <div
          data-testid="media-punchline"
          className={`punch-blur ${revealed ? 'is-revealed' : ''}`}
          onScroll={media.length > 1 ? onCarouselScroll : undefined}
          tabIndex={0}
          style={{
            marginTop: 12,
            aspectRatio: ratio,
            maxHeight: big ? 520 : 420,
            borderRadius: 12,
            overflow: 'hidden',
            background: '#F1EFEC',
            display: 'flex',
            scrollSnapType: media.length > 1 ? 'x mandatory' : undefined,
            overflowX: media.length > 1 ? 'auto' : 'hidden',
          }}
        >
          {media.map((m, i) => (
            <img
              key={i}
              src={m.url ?? undefined}
              alt={payload.setup ? `${payload.setup} — panel ${i + 1}` : `joke image ${i + 1}`}
              loading="lazy"
              draggable={false}
              style={{
                width: '100%', height: '100%', objectFit: 'cover',
                flex: '0 0 100%', scrollSnapAlign: 'start',
              }}
            />
          ))}
        </div>
        {media.length > 1 && revealed && (
          <div lang="en" className="eyebrow-mono" style={{ marginTop: 8, color: '#52525B' }}>
            <span>{carouselIndex + 1}/{media.length}</span> · swipe
          </div>
        )}
        {canReveal && <RevealCue label="Reveal punchline" onActivate={revealSetup} />}
      </div>
    )
  }

  if (fmt === 'video') {
    const media = payload.media ?? []
    const first = media[0]
    const isGif = !!first?.is_gif
    // Under reduced-motion, a GIF-video falls back to the same poster+controls
    // treatment as a regular video (no autoplay).
    const autoplayGif = isGif && !prefersReducedMotion
    const ratio = first?.width && first?.height ? `${first.width} / ${first.height}` : '16 / 9'
    const canReveal = interactive && !revealed
    const titleSize = big ? 24 : 16
    // GIF loops don't carry a meaningful "time remaining" — the chip is for
    // the plain-video reveal only.
    const durationLabel = !isGif ? formatDuration(first?.duration_ms) : null
    return (
      <div className={className} onClick={onBodyClick(canReveal, revealSetup)} style={{ cursor: canReveal ? 'pointer' : 'default' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: titleSize, color: skin.fg, lineHeight: READING_LINE_HEIGHT, marginTop: 14 }}>
          {payload.setup}
        </div>
        <div
          data-testid="media-punchline"
          className={`punch-blur ${revealed ? 'is-revealed' : ''}`}
          style={{
            marginTop: 12,
            position: 'relative',
            aspectRatio: ratio,
            maxHeight: big ? 520 : 420,
            borderRadius: 12,
            overflow: 'hidden',
            background: '#F1EFEC',
          }}
        >
          {revealed ? (
            <video
              ref={videoRef}
              data-testid="video-player"
              controls={!autoplayGif}
              autoPlay={autoplayGif}
              muted={autoplayGif}
              loop={autoplayGif}
              playsInline
              preload="metadata"
              poster={first?.poster_url ?? undefined}
              src={first?.url ?? undefined}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            <img
              src={first?.poster_url ?? undefined}
              alt={payload.setup ? `${payload.setup} — video preview` : 'video preview'}
              // PERF-006: the poster often sits far below the fold in a feed.
              loading="lazy"
              decoding="async"
              draggable={false}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          )}
          {revealed && durationLabel && <DurationChip label={durationLabel} />}
        </div>
        {canReveal && <RevealCue label="Reveal punchline" onActivate={revealSetup} />}
      </div>
    )
  }

  if (fmt === 'audio') {
    const media = payload.media ?? []
    const first = media[0]
    const canReveal = interactive && !revealed
    const titleSize = big ? 24 : 16
    const durationLabel = formatDuration(first?.duration_ms)
    return (
      <div className={className} onClick={onBodyClick(canReveal, revealSetup)} style={{ cursor: canReveal ? 'pointer' : 'default' }}>
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: titleSize, color: skin.fg, lineHeight: READING_LINE_HEIGHT, marginTop: 14 }}>
          {payload.setup}
        </div>
        <div
          data-testid="media-punchline"
          className={`punch-blur ${revealed ? 'is-revealed' : ''}`}
          style={{
            marginTop: 12,
            position: 'relative',
            height: AUDIO_CARD_HEIGHT,
            borderRadius: 12,
            overflow: 'hidden',
            background: '#F2E9FF',
            display: 'flex',
            alignItems: 'center',
            padding: '0 16px',
          }}
        >
          {revealed ? (
            <audio
              ref={audioRef}
              data-testid="audio-player"
              controls
              src={first?.url ?? undefined}
              style={{ width: '100%' }}
            />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' }}>
              <Music size={28} color="#6A1CF6" aria-hidden />
            </div>
          )}
          {revealed && durationLabel && <DurationChip label={durationLabel} />}
        </div>
        {canReveal && <RevealCue label="Reveal punchline" onActivate={revealSetup} />}
      </div>
    )
  }

  return null
}

/**
 * Locked payoff — shared by every format. Shows the free `setup` teaser (when
 * present), forces the `.punch-blur` ON over a redacted placeholder, and swaps
 * the reveal affordance for an unavailable notice. No reveal fires.
 */
function LockedBody({
  payload, skin, big, className,
}: {
  payload: JokePayload
  skin: SkinSpec
  big?: boolean
  className?: string
}) {
  const hasTeaser = !!payload.setup
  const titleSize = big ? 24 : 16
  const punchSize = big ? 44 : 22
  // Defense-in-depth: only dimensions are read here, never `item.url` — a
  // locked payload's media items may still carry a url (server bug, stale
  // cache, etc.) and this branch must never let that reach an <img>.
  const first = payload.media?.[0]
  const hasMedia = !!payload.media?.length
  return (
    <div className={className} style={{ marginTop: 14 }}>
      {hasTeaser && (
        <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: titleSize, color: skin.fg, lineHeight: READING_LINE_HEIGHT }}>
          {payload.setup}
        </div>
      )}
      {hasMedia ? (
        <div
          className="punch-blur"
          aria-hidden
          data-testid="locked-media-placeholder"
          style={{
            marginTop: hasTeaser ? 12 : 0,
            borderRadius: 12,
            background: 'repeating-linear-gradient(45deg, #E9E8E7, #E9E8E7 12px, #F1EFEC 12px, #F1EFEC 24px)',
            // Audio carries no width/height (nothing to reserve an aspect box
            // for) — locked audio always gets the same fixed-height card as
            // its unrevealed/revealed states.
            ...(first?.kind === 'audio'
              ? { height: AUDIO_CARD_HEIGHT }
              : {
                  aspectRatio: first?.width && first?.height ? `${first.width} / ${first.height}` : '4 / 3',
                  maxHeight: big ? 520 : 420,
                }),
          }}
        />
      ) : (
        <div
          className="punch-blur"
          aria-hidden
          style={{
            marginTop: hasTeaser ? 12 : 0,
            fontFamily: 'var(--font-display)',
            fontWeight: 900,
            fontSize: punchSize,
            letterSpacing: '-0.02em',
            color: skin.fg,
            lineHeight: DISPLAY_LINE_HEIGHT,
          }}
        >
          {LOCKED_FILL}
        </div>
      )}
      <p lang="en" role="status" style={{ marginTop: 16, fontSize: 13, color: skin.fg }}>This joke is unavailable.</p>
    </div>
  )
}
