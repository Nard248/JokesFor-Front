import { readableTextOn } from '@/lib/contrast'
import { useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router'
import { ArrowRight, Check, X } from 'lucide-react'
import { useUpdatePreferences } from '@/features/preferences'
import { useVibesCatalog, useMyVibes, useUpdateMyVibes } from '@/features/vibes'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import type { Vibe } from '@/lib/api'

/**
 * Flow — onboarding, cut to one optional screen (decision D-07, data minimisation).
 *
 * The reader may pick vibes (the API requires 3–12) or skip. Nothing else is
 * asked: no format preference (it was never persisted), no delivery time, days,
 * push or streak-saver (no push channel exists, so those were false promises).
 *
 * Continue: PUT /users/me/vibes/ → PATCH preferences `{onboarding_completed: true}`
 * (and nothing else) → /flow-canvas.
 * Skip: straight to /flow-canvas, no request.
 */
export function FlowPage() {
  const navigate = useNavigate()
  const updatePreferences = useUpdatePreferences()
  const updateMyVibes = useUpdateMyVibes()
  const { isMobile, isTablet } = useBreakpoint()

  // Real vibes catalog + user's existing selection (for resume case).
  const { data: vibesCatalog, isError: catalogFailed, refetch: refetchCatalog } = useVibesCatalog()
  const { data: myVibes } = useMyVibes()

  // null until the reader toggles a vibe; until then their saved selection
  // (resume case, from /users/me/vibes/) is what's shown and submitted.
  const [pickedVibes, setPickedVibes] = useState<Set<string> | null>(null)
  const savedVibes = useMemo(() => new Set((myVibes ?? []).map((mv) => mv.vibe.slug)), [myVibes])
  const vibes = pickedVibes ?? savedVibes
  const [vibesError, setVibesError] = useState<string | null>(null)

  const saving = updateMyVibes.isPending || updatePreferences.isPending

  const skip = () => navigate('/flow-canvas', { replace: true })

  const finish = () => {
    if (vibes.size < 3) {
      setVibesError('Pick at least 3 vibes to continue, or skip this step.')
      return
    }
    setVibesError(null)
    // PUT /users/me/vibes/ — atomically replaces the selection and projects it
    // onto the preferred tones/contexts that drive the daily joke.
    updateMyVibes.mutate(Array.from(vibes), {
      onSuccess: () => {
        // D-07: only the completion flag. Never notification_* or streak_saver.
        updatePreferences.mutate(
          { onboardingCompleted: true },
          { onSettled: () => navigate('/flow-canvas', { replace: true }) },
        )
      },
      onError: (err: unknown) => {
        const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail
        setVibesError(msg ?? 'Could not save your vibes. Try again, or skip this step.')
      },
    })
  }

  const sidePad = isMobile ? 16 : isTablet ? 40 : 32

  return (
    <div
      className="page-enter"
      style={{ minHeight: '100vh', background: 'var(--color-flow-bg)', display: 'flex', flexDirection: 'column' }}
    >
      {/* Header — logo, skip */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: isMobile ? `10px ${sidePad}px` : `22px ${sidePad}px`,
          borderBottom: '1px solid var(--color-border-light)',
        }}
      >
        <Link
          to="/"
          style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: 'var(--color-flow-ink)' }}
        >
          <img src="/Logos/appicon_purple.svg" alt="" style={{ width: 32, height: 32, borderRadius: 8 }} />
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, letterSpacing: '-0.01em' }}>
            JokesFor
          </span>
        </Link>
        <button
          type="button"
          onClick={skip}
          className="eyebrow-mono"
          style={{
            color: 'var(--color-text-secondary)',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            padding: '0 4px',
          }}
        >
          Skip <X size={12} aria-hidden="true" />
        </button>
      </header>

      {/* Main */}
      <main
        style={{
          flex: 1,
          padding: isMobile ? `20px ${sidePad}px` : isTablet ? '40px 40px' : '56px 88px',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <StepVibes
          catalog={vibesCatalog}
          catalogFailed={catalogFailed && !vibesCatalog}
          onRetryCatalog={() => void refetchCatalog()}
          vibes={vibes}
          compact={isMobile}
          onToggle={(id) =>
            setPickedVibes((prev) => {
              const next = new Set(prev ?? savedVibes)
              if (next.has(id)) next.delete(id)
              else next.add(id)
              return next
            })
          }
        />
      </main>

      {/* Footer — continue. Sticky so the primary action is always in view. */}
      <footer
        style={{
          position: 'sticky',
          bottom: 0,
          zIndex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 18,
          padding: isMobile ? `12px ${sidePad}px calc(12px + env(safe-area-inset-bottom))` : `22px ${sidePad}px`,
          borderTop: '1px solid var(--color-border-light)',
          background: '#fff',
          flexWrap: 'wrap',
        }}
      >
        {/* The save error sits in the sticky footer, next to Continue, so it is
            in view on a phone instead of below the fold under the footer. */}
        {vibesError && (
          <div
            role="alert"
            data-testid="flow-error"
            style={{
              flexBasis: '100%',
              padding: 12,
              borderRadius: 12,
              background: 'rgba(214, 67, 43, 0.08)',
              border: '1px solid rgba(214, 67, 43, 0.2)',
              color: '#A02B16',
              fontSize: 14,
            }}
          >
            {vibesError}
          </div>
        )}
        {/* Phones: the header Skip scrolls away, so the sticky footer offers
            it next to Continue (the error copy says "or skip this step"). */}
        {isMobile ? (
          <button
            type="button"
            onClick={skip}
            style={{ minHeight: 48, padding: '0 16px', background: 'none', border: 'none', color: 'var(--color-text-secondary)', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}
          >
            Skip
          </button>
        ) : (
          <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>Optional — you can skip this.</span>
        )}
        <button
          type="button"
          onClick={finish}
          disabled={vibes.size < 3 || saving}
          className="btn-flow-primary"
          style={isMobile ? { flex: 1, justifyContent: 'center' } : undefined}
        >
          {saving ? 'Saving…' : 'Continue'}
          {!saving && <ArrowRight size={16} aria-hidden="true" />}
        </button>
      </footer>

      {/* Locally-scoped button styles to avoid touching global CSS */}
      <style>{`
        .btn-flow-primary {
          height: 48px; padding: 0 24px; border: 0; border-radius: 9999px;
          font-family: var(--font-sans); font-weight: 700; font-size: 15px;
          background: #6A1CF6; color: #fff; cursor: pointer;
          display: inline-flex; align-items: center; gap: 8px;
          transition: background 0.12s ease, transform 0.12s ease;
        }
        .btn-flow-primary:hover { background: #5D00E4; }
        .btn-flow-primary:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-flow-primary:active { transform: translateY(1px); }
      `}</style>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// The one step — vibes
// ──────────────────────────────────────────────────────────────────────────

function StepVibes({
  catalog,
  vibes,
  compact,
  onToggle,
  catalogFailed = false,
  onRetryCatalog,
}: {
  catalog: Vibe[] | undefined
  catalogFailed?: boolean
  onRetryCatalog?: () => void
  vibes: Set<string>
  compact: boolean
  onToggle: (slug: string) => void
}) {
  const gridColumns = compact ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(220px, 1fr))'
  const cardHeight = compact ? 128 : 160
  return (
    <>
      <span className="eyebrow-mono">Optional · takes 10 seconds</span>
      <h1
        style={{
          marginTop: 8,
          fontFamily: 'var(--font-display)',
          fontWeight: 900,
          fontSize: compact ? '2rem' : 'clamp(2.5rem, 4vw, 3.5rem)',
          letterSpacing: '-0.02em',
          color: 'var(--color-flow-ink)',
          lineHeight: 1.05,
          maxWidth: 880,
        }}
      >
        What's your <em className="wink">flavor</em> of funny?
      </h1>
      <p
        style={{
          marginTop: compact ? 10 : 14,
          fontSize: compact ? 16 : 18,
          color: 'var(--color-text-secondary)',
          lineHeight: 1.5,
          maxWidth: 680,
        }}
      >
        Pick at least 3 and we'll tune your daily joke around them. Not sure? Skip it.
      </p>
      <div style={{ marginTop: compact ? 20 : 36, flex: 1 }}>
        {catalogFailed ? (
          // A failed catalog request used to leave an empty grid with no
          // message and no way forward but Skip.
          <div role="alert" style={{ padding: 16, borderRadius: 12, background: 'rgba(214, 67, 43, 0.08)', border: '1px solid rgba(214, 67, 43, 0.2)', color: '#A02B16', fontSize: 14, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span>Couldn't load the vibes. Check your connection and try again, or skip this step.</span>
            <button type="button" onClick={onRetryCatalog} style={{ minHeight: 44, padding: '0 16px', borderRadius: 9999, border: '1px solid #A02B16', background: '#fff', color: '#A02B16', fontWeight: 700, cursor: 'pointer' }}>
              Try again
            </button>
          </div>
        ) : !catalog ? (
          <VibesSkeleton columns={gridColumns} height={cardHeight} gap={compact ? 10 : 14} />
        ) : (
          <div
            data-testid="vibe-grid"
            style={{ display: 'grid', gridTemplateColumns: gridColumns, gap: compact ? 10 : 14 }}
          >
            {catalog.map((v) => {
              const on = vibes.has(v.slug)
              // The swatch pair is seeded data; Surreal's white on #AC8EFF is
              // 2.6:1, so a pair under 4.5:1 falls back to ink.
              const fg = readableTextOn(v.swatch_bg, v.swatch_fg)
              return (
                <button
                  key={v.slug}
                  type="button"
                  onClick={() => onToggle(v.slug)}
                  aria-pressed={on}
                  style={{
                    position: 'relative',
                    height: cardHeight,
                    minWidth: 0,
                    borderRadius: 18,
                    padding: compact ? 14 : 18,
                    border: `2px solid ${on ? v.swatch_bg : 'var(--color-border-light)'}`,
                    background: on ? v.swatch_bg : '#fff',
                    color: on ? fg : 'var(--color-flow-ink)',
                    textAlign: 'left',
                    cursor: 'pointer',
                    transition: 'transform 0.12s ease',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ fontSize: compact ? 28 : 32 }}>{v.icon}</div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 800,
                        fontSize: compact ? 16 : 18,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {v.label}
                    </div>
                    <div style={{ fontSize: 12, opacity: on ? 1 : 0.75, /* faded swatch text was 4.26–4.33:1 on a selected card */ marginTop: 2, overflowWrap: 'anywhere' }}>{v.subtitle}</div>
                  </div>
                  {on && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 12,
                        right: 12,
                        width: 24,
                        height: 24,
                        borderRadius: 12,
                        background: fg,
                        color: v.swatch_bg,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Check size={14} strokeWidth={3} aria-hidden="true" />
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        )}
        <div style={{ marginTop: compact ? 16 : 24, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="tag-flow lime">{vibes.size} picked</span>
          <span style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>
            {vibes.size < 3 ? 'Pick at least 3 to continue.' : 'Aim for 3–6. Pick more, get more variety.'}
          </span>
        </div>
      </div>
    </>
  )
}

function VibesSkeleton({ columns, height, gap }: { columns: string; height: number; gap: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: columns, gap }}>
      {Array.from({ length: 12 }).map((_, i) => (
        <div
          key={i}
          style={{
            height,
            borderRadius: 18,
            background: 'var(--color-surface-light)',
            border: '2px solid var(--color-border-light)',
          }}
        />
      ))}
    </div>
  )
}
