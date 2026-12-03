import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Search as SearchIcon, Check, Dice5, Users } from 'lucide-react'
import { FlowJokeCard } from '@/components/FlowJokeCard'
import { jokeToFlowData } from '@/components/flowJokeData'
import { type FlowJokeFormat, FLOW_FORMAT_TO_BACKEND_SLUG, FORMAT_LABEL } from '@/components/jokeFormats'
import { FlowAppShell } from '@/components/FlowAppShell'
import type { JokeSearchParams } from '@/features/jokes'
import { useBrowseSelection } from '@/features/discovery/context'
import { EMPTY_SELECTION, SELECTION_KEYS, selectionParams } from '@/features/discovery/selection'
import { useDiscoveryStore } from '@/features/discovery/store'
import { usePagedJokes } from '@/features/discovery/usePagedJokes'
import { useFormats } from '@/features/create/queries'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { Skeleton } from '@/components/ui/skeleton'
import { Seo } from '@/lib/seo'
import { jokesApi } from '@/lib/api'

/**
 * Explore — three-axis chip-rail filter + format-aware masonry results.
 * Per Docs/JokesFor/parts/flow-screens.jsx (07 · EXPLORE).
 *
 * Three filter axes:
 *   - FORMAT  ("how it lands"): every format from /formats/ (text and media)
 *   - THEME   ("what it's about"): work, family, food, tech, school, …
 *   - CATEGORY ("how it feels"): wholesome, office, dad, puns, nerd, surreal, dark, edgy
 *
 * Results render as a 3-column masonry of FlowJokeCard. Stack any chips.
 */
export function ExplorePage() {
  const selection = useBrowseSelection()
  const [searchParams, setSearchParams] = useSearchParams()
  const { isMobile, isTablet } = useBreakpoint()
  const masonryCols = isMobile ? 1 : isTablet ? 2 : 3
  const formats = useFormatOptions()
  // The URL owns the filters (as SearchPage does), so refresh, Back from a
  // joke and shared links keep them. Values are backend slugs, comma-joined.
  // Only values the chips offer count: an unknown, stale or hidden slug from a
  // hand-edited or old link (?joke_format=bogus, ?tones=kid-safe — D-09) is
  // neither sent to the API nor counted nor shown as a raw pill.
  const known = useMemo<Record<FilterKey, ReadonlySet<string>>>(() => ({
    joke_format: new Set([...FALLBACK_FORMATS, ...formats].map((f) => f.id)),
    context_tags: THEME_IDS,
    tones: CATEGORY_IDS,
  }), [formats])
  const fmts = useMemo(() => splitSlugs(searchParams.get('joke_format')).filter((slug) => known.joke_format.has(slug)), [searchParams, known])
  const themes = useMemo(() => splitSlugs(searchParams.get('context_tags')).filter((slug) => known.context_tags.has(slug)), [searchParams, known])
  const cats = useMemo(() => splitSlugs(searchParams.get('tones')).filter((slug) => known.tones.has(slug)), [searchParams, known])
  const toggleFilter = (key: FilterKey, value: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      const values = new Set(splitSlugs(prev.get(key)).filter((slug) => known[key].has(slug)))
      if (values.has(value)) values.delete(value)
      else values.add(value)
      if (values.size > 0) next.set(key, [...values].join(','))
      else next.delete(key)
      next.delete('page')
      return next
    }, { replace: true, preventScrollReset: true })
  }

  // Build the real /jokes/ query from the three chip axes. `page` keeps the
  // query enabled even with no filters (so the default listing shows real
  // jokes, not an empty grid). Filters map to the backend params per the API:
  //   Format chips  → joke_format (backend format slug)
  //   Theme chips   → context_tags (comma slugs)
  //   Category chips→ tones (comma slugs)
  const params = useMemo<JokeSearchParams>(() => {
    const p: JokeSearchParams = { ...selectionParams(selection), page_size: 30, ordering: '-created_at' }
    if (fmts.length > 0) p.joke_format = fmts.join(',')
    if (themes.length > 0) p.context_tags = themes.join(',')
    if (cats.length > 0) p.tones = cats.join(',')
    return p
  }, [fmts, themes, cats, selection])

  const { data, isLoading, isError, isFetching, jokes, loadMore, loadMoreFailed, refetch } = usePagedJokes(params)
  const totalCount = data?.count ?? 0
  // No count until the first page answers: a "0 jokes" while loading reads as
  // an empty catalogue (VIS-007).
  const countLabel = data ? `${totalCount.toLocaleString()} joke${totalCount === 1 ? '' : 's'}` : null

  const hasMore = jokes.length < totalCount

  const chipFilterCount = fmts.length + themes.length + cats.length
  // The phone drawer starts closed even when the URL filters (a shared link, a
  // reload, Back from a joke): its 29 chips would push the first joke below
  // the fold again. The summary counts the filters and the active-filter pills
  // show which ones apply (UXR-019).
  const [filtersOpen, setFiltersOpen] = useState(false)
  const activeCount = fmts.length + themes.length + cats.length + Object.values(selection).filter(Boolean).length
  const clearAll = () => {
    useDiscoveryStore.getState().setSelection(EMPTY_SELECTION)
    // The saved selection is now empty too, so the URL needs no empty
    // ?language=&country=&culture_tags= to override it: drop every filter key.
    const next = new URLSearchParams(searchParams)
    for (const key of [...FILTER_KEYS, ...SELECTION_KEYS, 'page']) next.delete(key)
    setSearchParams(next, { replace: true, preventScrollReset: true })
  }

  const filterRows = (
    <>
      <FilterRow label="Format" sub="How it lands" eyebrowColor="#1A1A1A" isMobile={isMobile}>
        {formats.map((f) => (
          <ChipFilter
            key={f.id}
            active={fmts.includes(f.id)}
            onClick={() => toggleFilter('joke_format', f.id)}
            isMobile={isMobile}
          >
            {f.label}
          </ChipFilter>
        ))}
      </FilterRow>
      <FilterRow label="Theme" sub="What it's about" eyebrowColor="#6A1CF6" topBorder isMobile={isMobile}>
        {THEMES.map((t) => (
          <ChipFilter
            key={t.id}
            active={themes.includes(t.id)}
            onClick={() => toggleFilter('context_tags', t.id)}
            isMobile={isMobile}
          >
            {t.label}
          </ChipFilter>
        ))}
      </FilterRow>
      <FilterRow label="Category" sub="How it feels" eyebrowColor="#3A4A00" topBorder isMobile={isMobile}>
        {CATEGORIES.map((c) => (
          <ChipFilter
            key={c.id}
            active={cats.includes(c.id)}
            onClick={() => toggleFilter('tones', c.id)}
            isMobile={isMobile}
          >
            {c.label}
          </ChipFilter>
        ))}
      </FilterRow>
    </>
  )

  return (
    <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
      <Seo
        title="Explore jokes · JokesFor"
        description="Browse jokes by format, theme and category. Stack filters to find the right joke for any moment."
        canonicalPath="/explore"
      />
      <FlowAppShell active="explore">
        <div style={{ padding: '40px 0' }}>
          {/* Hero */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: isMobile ? 20 : 32, alignItems: 'end' }}>
            <div>
              <div className="eyebrow-mono" style={{ display: 'flex', alignItems: 'center', gap: 6, minHeight: 16 }}>
                Explore{countLabel ? ` · ${countLabel}` : ''}
                {!countLabel && isLoading && <Skeleton data-testid="explore-count-skeleton" className="h-3 w-20" />}
              </div>
              <h1
                style={{
                  marginTop: 8,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 900,
                  fontSize: 'clamp(2.5rem, 5vw, 3.75rem)',
                  letterSpacing: '-0.02em',
                  lineHeight: 1.05,
                  color: '#1A1A1A',
                }}
              >
                Find a joke <em className="wink">for any moment.</em>
              </h1>
              <p style={{ marginTop: 14, fontSize: 18, color: '#52525B', maxWidth: 520 }}>
                Filter by format (how it lands), theme (what it's about), and category (how it feels). Stack as many as you like.
              </p>
            </div>
            <Link
              to="/search"
              style={{
                padding: 14,
                background: '#fff',
                border: '1px solid #E9E8E7',
                borderRadius: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                textDecoration: 'none',
                color: '#1A1A1A',
              }}
            >
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: '#F2E9FF',
                  color: '#6A1CF6',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <SearchIcon size={16} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14 }}>Or describe the moment…</div>
                <div style={{ fontSize: 14, color: '#52525B' }}>Try "first day at work" or "wedding toast"</div>
              </div>
            </Link>
          </div>

          {/* ── Communities entry: themes become audiences ── */}
          <Link
            to="/communities"
            className="mt-6 flex items-center gap-3 rounded-2xl border border-[#E9E8E7] bg-white p-4 no-underline transition-colors hover:border-[#6A1CF6]"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F2E9FF] text-[#6A1CF6]">
              <Users size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-[#1A1A1A]" style={{ fontFamily: 'var(--font-display)' }}>
                Communities
              </span>
              <span className="block text-sm text-[#52525B]">
                See the groups that form around each theme, and the ones you already belong to.
              </span>
            </span>
            <span className="text-sm font-bold text-[#6A1CF6]">Open →</span>
          </Link>

          {/* ── Three-axis chip rails. On a phone they fold behind "Filters (n)"
               so the first joke is on the first screen (UXR-019). ── */}
          {isMobile ? (
            <details
              open={filtersOpen}
              onToggle={(event) => setFiltersOpen(event.currentTarget.open)}
              style={{ ...filterPanelStyle, marginTop: 20, padding: '4px 16px' }}
            >
              <summary
                style={{
                  cursor: 'pointer',
                  padding: '10px 0',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 16,
                  lineHeight: '24px',
                  color: '#1A1A1A',
                }}
              >
                Filters{chipFilterCount > 0 ? ` (${chipFilterCount})` : ''}
              </summary>
              {filterRows}
            </details>
          ) : (
            <div style={{ ...filterPanelStyle, marginTop: 36, padding: '24px 28px' }}>{filterRows}</div>
          )}

          {/* Active filters bar */}
          <div style={{ marginTop: 18, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <span className="eyebrow-mono">
              {countLabel ? `${countLabel} · ` : ''}
              {activeCount > 0 ? `${activeCount} filter${activeCount > 1 ? 's' : ''} on` : 'no filters'}
            </span>
            {activeCount > 0 && (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {fmts.map((id) => {
                    const f = formats.find((x) => x.id === id)
                    return (
                      <Chip
                        key={'f' + id}
                        background="#1A1A1A"
                        color="#fff"
                        onClick={() => toggleFilter('joke_format', id)}
                      >
                        {f?.label ?? id} ✕
                      </Chip>
                    )
                  })}
                  {themes.map((id) => {
                    const t = THEMES.find((x) => x.id === id)
                    return (
                      <Chip
                        key={'t' + id}
                        background="#6A1CF6"
                        color="#fff"
                        onClick={() => toggleFilter('context_tags', id)}
                      >
                        {t?.label ?? id} ✕
                      </Chip>
                    )
                  })}
                  {cats.map((id) => {
                    const c = CATEGORIES.find((x) => x.id === id)
                    return (
                      <Chip
                        key={'c' + id}
                        background="#CAFD00"
                        color="#3A4A00"
                        onClick={() => toggleFilter('tones', id)}
                      >
                        {c?.label ?? id} ✕
                      </Chip>
                    )
                  })}
                </div>
                <button
                  type="button"
                  onClick={clearAll}
                  style={{
                    // VIS-009: 14px copy floor; 44px touch height on phones.
                    height: isMobile ? 44 : 32,
                    fontSize: 14,
                    padding: '0 12px',
                    marginLeft: 'auto',
                    border: '1px solid #E9E8E7',
                    borderRadius: 9999,
                    background: 'transparent',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  Clear all
                </button>
              </>
            )}
          </div>

          {/* ── Results: format-aware masonry ── */}
          {isLoading ? (
            <ResultsSkeleton cols={masonryCols} />
          ) : isError ? (
            <ErrorState retrying={isFetching} onRetry={() => { void refetch() }} />
          ) : jokes.length > 0 ? (
            <>
            <div style={{ marginTop: 24, columnCount: masonryCols, columnGap: 18 }}>
              {jokes.map((joke) => {
                const flow = jokeToFlowData(joke)
                return flow && (
                  <div key={joke.id} style={{ breakInside: 'avoid', marginBottom: 18 }}>
                    {/* Link to the real detail so a click opens the correct joke and
                        logs a real view (?source=explore). */}
                    <Link to={`/jokes/${joke.id}?source=explore`} style={{ textDecoration: 'none', color: 'inherit' }}>
                      <FlowJokeCard joke={flow} source="explore" />
                    </Link>
                  </div>
                )
              })}
            </div>
            {/* Always mounted so the failure is announced when it appears. */}
            <p
              role="status"
              style={{ marginTop: loadMoreFailed ? 28 : 0, fontSize: 16, color: '#52525B', textAlign: 'center' }}
            >
              {loadMoreFailed ? "Couldn't load more jokes. Check your connection and try again." : ''}
            </p>
            {(hasMore || loadMoreFailed) && (
              <div style={{ marginTop: loadMoreFailed ? 12 : 28, display: 'flex', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn-flow-ghost"
                  style={{ height: 44, padding: '0 24px' }}
                  disabled={isFetching}
                  onClick={loadMore}
                >
                  {loadMoreFailed
                    ? (isFetching ? 'Trying again…' : 'Try again')
                    : isFetching ? 'Loading…' : `Load more · ${jokes.length.toLocaleString()} of ${totalCount.toLocaleString()}`}
                </button>
              </div>
            )}
            </>
          ) : (
            <EmptyState onClear={clearAll} />
          )}
        </div>
      </FlowAppShell>
    </div>
  )
}

const filterPanelStyle: React.CSSProperties = {
  background: '#fff',
  border: '1px solid #E9E8E7',
  borderRadius: 20,
  boxShadow: '0 4px 20px rgba(15,14,18,0.04)',
}

// ──────────────────────────────────────────────────────────────────────────
// Filter row + chip components
// ──────────────────────────────────────────────────────────────────────────

interface FilterRowProps {
  label: string
  sub: string
  eyebrowColor: string
  topBorder?: boolean
  isMobile?: boolean
  children: React.ReactNode
}

function FilterRow({ label, sub, eyebrowColor, topBorder, isMobile, children }: FilterRowProps) {
  return (
    <div
      style={{
        display: 'grid',
        // Stack the label above the chips on mobile so the chip rail gets full width.
        gridTemplateColumns: isMobile ? '1fr' : '110px 1fr',
        alignItems: isMobile ? 'start' : 'center',
        gap: isMobile ? 10 : 18,
        padding: '14px 0',
        borderTop: topBorder ? '1px solid #E9E8E7' : '0',
      }}
    >
      <div>
        <span className="eyebrow-mono" style={{ color: eyebrowColor }}>
          {label}
        </span>
        <div style={{ fontSize: 14, color: '#52525B', marginTop: 2 }}>
          {sub}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{children}</div>
    </div>
  )
}

interface ChipFilterProps {
  active: boolean
  onClick: () => void
  isMobile?: boolean
  children: React.ReactNode
}

/**
 * Multi-select filter chip. Selected state follows decisions.md D-16: tint
 * background, #6A1CF6 border (5.75:1 on the tint, WCAG 1.4.11), deep-purple
 * text and a check icon, so the state never relies on colour alone.
 */
function ChipFilter({ active, onClick, isMobile, children }: ChipFilterProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      style={{
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        height: isMobile ? 44 : 34,
        padding: isMobile ? '0 16px' : '0 14px',
        fontSize: 14,
        whiteSpace: 'nowrap',
        background: active ? '#F2E9FF' : '#fff',
        color: active ? '#4D13B6' : '#1A1A1A',
        border: `1px solid ${active ? '#6A1CF6' : '#E9E8E7'}`,
        borderRadius: 9999,
        fontFamily: 'inherit',
        fontWeight: 600,
      }}
    >
      {active && <Check size={14} strokeWidth={3} aria-hidden="true" />}
      {children}
    </button>
  )
}

interface ChipProps {
  background: string
  color: string
  onClick: () => void
  children: React.ReactNode
}

function Chip({ background, color, onClick, children }: ChipProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        // VIS-009: active-filter pills at the 14px copy floor.
        minHeight: 32,
        fontSize: 14,
        padding: '0 12px',
        background,
        color,
        border: `1px solid ${background}`,
        borderRadius: 9999,
        fontFamily: 'inherit',
        fontWeight: 600,
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  )
}

function ResultsSkeleton({ cols = 3 }: { cols?: number }) {
  return (
    <div style={{ marginTop: 24, columnCount: cols, columnGap: 18 }} aria-busy="true">
      {Array.from({ length: 9 }).map((_, i) => (
        <div
          key={i}
          style={{
            breakInside: 'avoid',
            marginBottom: 18,
            height: 160 + (i % 3) * 40,
            background: '#F2F0F0',
            borderRadius: 18,
          }}
        />
      ))}
    </div>
  )
}

function ErrorState({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return (
    <div
      role="alert"
      style={{
        marginTop: 24,
        padding: '48px 32px',
        border: '1px dashed #E9E8E7',
        borderRadius: 18,
        textAlign: 'center',
        background: '#fff',
      }}
    >
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 28, color: '#1A1A1A', letterSpacing: '-0.02em' }}>
        Couldn't load jokes.
      </div>
      <p style={{ marginTop: 8, fontSize: 16, color: '#52525B' }}>Check your connection, then try again.</p>
      <button
        type="button"
        className="btn-flow-primary"
        style={{ marginTop: 18, height: 44 }}
        disabled={retrying}
        onClick={onRetry}
      >
        {retrying ? 'Trying again…' : 'Try again'}
      </button>
    </div>
  )
}

function EmptyState({ onClear }: { onClear: () => void }) {
  const navigate = useNavigate()
  const [surprising, setSurprising] = useState(false)
  // "Surprise me" had no handler (a dead control, 3.5). It now opens a random
  // joke the server is allowed to serve this reader; if that fails, it clears
  // the filters so the reader still gets jokes.
  const surprise = () => {
    if (surprising) return
    setSurprising(true)
    jokesApi
      .getRandom()
      .then((r) => navigate(`/jokes/${r.data.id}`))
      .catch(() => {
        setSurprising(false)
        onClear()
      })
  }
  return (
    <div
      style={{
        marginTop: 32,
        padding: '56px 32px',
        border: '1px dashed #E9E8E7',
        borderRadius: 18,
        textAlign: 'center',
        background: '#fff',
      }}
    >
      <div
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 900,
          fontSize: 32,
          letterSpacing: '-0.02em',
          color: '#1A1A1A',
        }}
      >
        No jokes match <em className="wink">all that.</em>
      </div>
      <p style={{ marginTop: 8, fontSize: 18, color: '#52525B' }}>
        Try removing a filter — or surrender and let the editors choose.
      </p>
      <div style={{ marginTop: 18, display: 'flex', gap: 8, justifyContent: 'center' }}>
        <button type="button" onClick={onClear} className="btn-flow-primary" style={{ height: 42 }}>
          Clear filters
        </button>
        <button type="button" className="btn-flow-ghost" style={{ height: 44 }} onClick={surprise} disabled={surprising} aria-busy={surprising || undefined}>
          <Dice5 size={14} aria-hidden="true" /> Surprise me
        </button>
      </div>
    </div>
  )
}


// ──────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────

const FILTER_KEYS = ['joke_format', 'context_tags', 'tones'] as const
type FilterKey = typeof FILTER_KEYS[number]

/** A comma list from the URL → unique, trimmed slugs in the order chosen. */
function splitSlugs(value: string | null): string[] {
  return [...new Set((value ?? '').split(',').map((slug) => slug.trim()).filter(Boolean))]
}

// ──────────────────────────────────────────────────────────────────────────
// Static data — replace with real /jokes/ + /tones/ + /context-tags/
// when the adapter gets backend wiring.
// ──────────────────────────────────────────────────────────────────────────

// Display order for the format chips: text formats first, then media. `id` is
// the backend joke_format slug written to the URL and sent to the API.
const FORMAT_ORDER: FlowJokeFormat[] = ['oneliner', 'setup', 'knock', 'story', 'anti', 'observ', 'image', 'audio', 'video']
const FALLBACK_FORMATS: FormatOption[] = FORMAT_ORDER.map((f) => ({ id: FLOW_FORMAT_TO_BACKEND_SLUG[f], label: FORMAT_LABEL[f] }))

interface FormatOption { id: string; label: string }

/**
 * Every format the server publishes (all 9, media included), in FORMAT_ORDER
 * with any new server format last. Until /formats/ answers, or if it fails,
 * the local list of the same 9 keeps the chips usable.
 */
function useFormatOptions(): FormatOption[] {
  const { data } = useFormats()
  return useMemo(() => {
    if (!data?.length) return FALLBACK_FORMATS
    const rank = (slug: string) => {
      const index = FORMAT_ORDER.indexOf(slug as FlowJokeFormat)
      return index === -1 ? FORMAT_ORDER.length : index
    }
    return [...data]
      .sort((a, b) => rank(a.slug) - rank(b.slug))
      .map((format) => ({ id: FLOW_FORMAT_TO_BACKEND_SLUG[format.slug] ?? format.slug, label: format.name }))
  }, [data])
}

const THEMES = [
  { id: 'work', label: 'Work' },
  { id: 'family', label: 'Family' },
  { id: 'food', label: 'Food' },
  { id: 'tech', label: 'Tech' },
  { id: 'school', label: 'School' },
  { id: 'dating', label: 'Dating' },
  { id: 'animals', label: 'Animals' },
  { id: 'science', label: 'Science' },
  { id: 'travel', label: 'Travel' },
  { id: 'money', label: 'Money' },
  { id: 'weather', label: 'Weather' },
  { id: 'mondays', label: 'Mondays' },
]

// `id` is the exact backend tone slug sent as `tones`. Verified against
// /jokes/?tones=… — `office` returned 0 rows, the real slug is
// `office-proper`. `kid-safe` is not offered: audience suitability is an age
// rating, not a category (decisions.md D-09, display-only).
const CATEGORIES = [
  { id: 'wholesome', label: 'Wholesome' },
  { id: 'office-proper', label: 'Office-proper' },
  { id: 'dad', label: 'Dad' },
  { id: 'puns', label: 'Puns' },
  { id: 'nerd', label: 'Nerd' },
  { id: 'surreal', label: 'Surreal' },
  { id: 'dark', label: 'Dark' },
  { id: 'edgy', label: 'Edgy' },
]

const THEME_IDS: ReadonlySet<string> = new Set(THEMES.map((t) => t.id))
const CATEGORY_IDS: ReadonlySet<string> = new Set(CATEGORIES.map((c) => c.id))
