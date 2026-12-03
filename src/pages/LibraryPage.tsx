import { useState, useMemo, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Search, Plus, ArrowRight, Bookmark } from 'lucide-react'
import { FlowAppShell } from '@/components/FlowAppShell'
import { Seo } from '@/lib/seo'
import { FlowJokeCard } from '@/components/FlowJokeCard'
import { savedJokeToFlowData } from '@/components/flowJokeData'
import { useAuth } from '@/features/auth'
import { useCollections } from '@/features/collections'
import { useSavedJokePages } from '@/features/saved-jokes'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { FEATURES } from '@/lib/features'
import type { SavedJoke } from '@/lib/api'

/**
 * LibraryPage — the "Saved" destination (decision D-05: one verb, Save; one
 * store, SavedJoke; one place, Saved). Route stays /library.
 *
 *  - Signed out: an invitation to sign in, and no /saved-jokes/ request.
 *  - Loading: skeletons, never a "0 saved" that is not true yet.
 *  - Error: a message with Retry, never an empty state.
 *  - Every save is listed, 100 per page, with Load more.
 *  - Reader collections only while FEATURES.readerCollections is on.
 */
const RETURN_TO = encodeURIComponent('/library')

const HEADING_STYLE: CSSProperties = {
  marginTop: 8,
  fontFamily: 'var(--font-display)',
  fontWeight: 900,
  fontSize: 'clamp(2.25rem, 5vw, 3.5rem)',
  letterSpacing: '-0.02em',
  color: 'var(--color-flow-ink)',
  lineHeight: 1.05,
}

const PANEL_STYLE: CSSProperties = {
  padding: '48px 24px',
  border: '1px dashed var(--color-border-light)',
  borderRadius: 18,
  textAlign: 'center',
  background: '#fff',
}

const PANEL_TITLE_STYLE: CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontWeight: 800,
  fontSize: 24,
  color: 'var(--color-flow-ink)',
  letterSpacing: '-0.01em',
  margin: 0,
}

const PANEL_TEXT_STYLE: CSSProperties = { marginTop: 8, fontSize: 16, lineHeight: 1.5, color: 'var(--color-text-secondary)' }

const SECTION_TITLE_STYLE: CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontWeight: 800,
  fontSize: 28,
  marginTop: 4,
  letterSpacing: '-0.02em',
  color: 'var(--color-flow-ink)',
}

/** Client-side search over the loaded saves: text, setup and punchline. */
function matches(row: SavedJoke, q: string): boolean {
  const joke = row.joke
  if (!joke) return false
  return [joke.text, joke.setup, joke.punchline].some((part) => (part ?? '').toLowerCase().includes(q))
}

export function LibraryPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth()

  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-flow-bg)' }}>
      <Seo title="Saved jokes · JokesFor" canonicalPath="/library" />
      <FlowAppShell active="library">
        <div style={{ padding: '40px 0' }}>
          {isAuthenticated ? (
            <SavedContent />
          ) : (
            <>
              <Hero eyebrow={null} />
              {authLoading ? <SavesSkeleton /> : <SignedOutState />}
            </>
          )}
        </div>
      </FlowAppShell>
    </div>
  )
}

function Hero({ eyebrow, action }: { eyebrow: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
      <div>
        {eyebrow}
        <h1 style={HEADING_STYLE}>Saved</h1>
        <p style={{ marginTop: 6, fontSize: 18, color: 'var(--color-text-secondary)' }}>
          Every joke you've saved, in one place.
        </p>
      </div>
      {action}
    </div>
  )
}

function SignedOutState() {
  return (
    <section aria-labelledby="saved-signed-out" style={{ ...PANEL_STYLE, marginTop: 32 }}>
      <h2 id="saved-signed-out" style={PANEL_TITLE_STYLE}>
        Sign in to keep the jokes you like
      </h2>
      <p style={PANEL_TEXT_STYLE}>Tap Save on any joke and find it here later, on any device.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 16 }}>
        <Link
          to={`/register?returnTo=${RETURN_TO}`}
          className="btn-flow-primary"
          style={{ display: 'inline-flex', height: 44, fontSize: 14, textDecoration: 'none' }}
        >
          Create account
        </Link>
        <Link
          to={`/login?returnTo=${RETURN_TO}`}
          className="btn-flow-ghost"
          style={{ display: 'inline-flex', height: 44, fontSize: 14, textDecoration: 'none' }}
        >
          Sign in
        </Link>
      </div>
    </section>
  )
}

function SavesSkeleton() {
  const { isMobile, isTablet } = useBreakpoint()
  const cols = isMobile ? 1 : isTablet ? 2 : 3
  return (
    <div role="status" aria-label="Loading your saved jokes" style={{ marginTop: 32 }}>
      <div
        aria-hidden="true"
        style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 18 }}
      >
        {Array.from({ length: cols * 2 }, (_, i) => (
          <div
            key={i}
            data-testid="saved-skeleton"
            style={{ height: 160, borderRadius: 18, background: 'var(--color-flow-line2)' }}
          />
        ))}
      </div>
    </div>
  )
}

function SavedContent() {
  const { isMobile, isTablet } = useBreakpoint()
  const masonryCols = isMobile ? 1 : isTablet ? 2 : 3
  const [query, setQuery] = useState('')
  const saves = useSavedJokePages(true)
  const { data, isPending, isError, refetch, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError } = saves

  const rows = useMemo(() => data?.pages.flatMap((page) => page.results) ?? [], [data])
  const total = data?.pages[0]?.count ?? rows.length
  const q = query.trim().toLowerCase()
  const filteredSaves = useMemo(() => (q ? rows.filter((row) => matches(row, q)) : rows), [q, rows])

  const showCollections = FEATURES.readerCollections

  const eyebrow = isPending ? (
    <span
      aria-hidden="true"
      data-testid="saved-count-skeleton"
      style={{ display: 'inline-block', width: 96, height: 14, borderRadius: 4, background: 'var(--color-flow-line2)' }}
    />
  ) : isError && !data ? null : (
    <span className="eyebrow-mono">{total} saved</span>
  )

  const newCollection = showCollections ? (
    // Collection creation lives on /collections (inline form). Ghost: the
    // page's one primary action belongs to the saves.
    <Link to="/collections" className="btn-flow-ghost" style={{ height: 44, fontSize: 14, textDecoration: 'none' }}>
      <Plus size={16} aria-hidden="true" /> New collection
    </Link>
  ) : undefined

  if (isPending) {
    return (
      <>
        <Hero eyebrow={eyebrow} action={newCollection} />
        <SavesSkeleton />
      </>
    )
  }

  if (isError && !data) {
    return (
      <>
        <Hero eyebrow={eyebrow} />
        <div role="alert" style={{ ...PANEL_STYLE, marginTop: 32 }}>
          <p style={PANEL_TITLE_STYLE}>We couldn't load your saved jokes.</p>
          <p style={PANEL_TEXT_STYLE}>Check your connection and try again.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="btn-flow-primary"
            style={{ display: 'inline-flex', marginTop: 16, height: 44, fontSize: 14 }}
          >
            Retry
          </button>
        </div>
      </>
    )
  }

  return (
    <>
      <Hero eyebrow={eyebrow} action={newCollection} />

      {rows.length > 0 && (
        <div
          style={{
            marginTop: 32,
            padding: 8,
            paddingLeft: 18,
            background: '#fff',
            border: '1px solid var(--color-border-light)',
            borderRadius: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            maxWidth: 640,
          }}
        >
          <Search size={16} color="var(--primary)" aria-hidden="true" style={{ flexShrink: 0 }} />
          {/* No `outline: none`: the global :focus-visible ring shows on
              keyboard focus (A11Y-004). */}
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={showCollections ? 'Search collections and saved jokes…' : 'Search your saved jokes…'}
            aria-label="Search saved jokes"
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 32,
              background: 'transparent',
              border: 0,
              borderRadius: 8,
              color: 'var(--color-flow-ink)',
              fontSize: 16,
              fontFamily: 'var(--font-sans)',
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="btn-flow-ghost"
              style={{ height: 32, padding: '0 12px', fontSize: 12 }}
            >
              Clear
            </button>
          )}
        </div>
      )}

      {showCollections && <CollectionsSection query={q} />}

      <section aria-labelledby={showCollections ? 'saved-jokes-heading' : undefined} style={{ marginTop: showCollections ? 56 : 32 }}>
        {showCollections && (
          <div style={{ marginBottom: 18 }}>
            <span className="eyebrow-mono">Recently saved</span>
            <h2 id="saved-jokes-heading" style={SECTION_TITLE_STYLE}>
              Things you've <em className="wink">kept.</em>
            </h2>
          </div>
        )}

        {filteredSaves.length > 0 ? (
          <>
            <div style={{ columnCount: masonryCols, columnGap: 18 }}>
              {filteredSaves.map((s) => {
                const flow = savedJokeToFlowData(s)
                return flow && (
                  <div key={s.id} style={{ breakInside: 'avoid', marginBottom: 18 }}>
                    <FlowJokeCard joke={flow} source="other" />
                  </div>
                )
              })}
            </div>
            {hasNextPage && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <button
                  type="button"
                  className="btn-flow-ghost"
                  onClick={() => void fetchNextPage()}
                  disabled={isFetchingNextPage}
                  aria-busy={isFetchingNextPage || undefined}
                  style={{ height: 44, fontSize: 14 }}
                >
                  {isFetchingNextPage ? 'Loading…' : 'Load more'}
                </button>
                {isFetchNextPageError && (
                  <p role="alert" style={{ fontSize: 14, color: 'var(--color-danger)', margin: 0 }}>
                    Couldn't load more saved jokes. Try again.
                  </p>
                )}
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
              {/* The page's one primary action once there are saves. */}
              <Link
                to="/explore"
                className="btn-flow-primary"
                style={{ display: 'inline-flex', height: 44, fontSize: 14, textDecoration: 'none' }}
              >
                Find more in Explore <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </>
        ) : (
          <SavesEmpty searching={!!q} />
        )}
      </section>
    </>
  )
}

/** Reader collections (only while FEATURES.readerCollections is on). */
function CollectionsSection({ query }: { query: string }) {
  const { data: collectionsData } = useCollections()
  const collections = useMemo(() => collectionsData?.results ?? [], [collectionsData])
  const filtered = useMemo(
    () => (query ? collections.filter((c) => c.name.toLowerCase().includes(query)) : collections),
    [query, collections],
  )
  return (
    <section aria-labelledby="collections-heading" style={{ marginTop: 48 }}>
      <div style={{ marginBottom: 18 }}>
        <span className="eyebrow-mono">Collections</span>
        <h2 id="collections-heading" style={SECTION_TITLE_STYLE}>
          {filtered.length === 1 ? 'One' : filtered.length} <em className="wink">curated</em>{' '}
          {filtered.length === 1 ? 'set' : 'sets'}.
        </h2>
      </div>
      {filtered.length > 0 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
          {filtered.map((c, i) => (
            <CollectionTile key={c.id} id={c.id} name={c.name} count={c.joke_count} isDefault={c.is_default} index={i} />
          ))}
        </div>
      ) : (
        <CollectionsEmpty searching={!!query} />
      )}
    </section>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Tile components
// ──────────────────────────────────────────────────────────────────────────

interface CollectionTileProps {
  id: number
  name: string
  count: number
  isDefault: boolean
  index: number
}

function CollectionTile({ id, name, count, isDefault, index }: CollectionTileProps) {
  // Cycle through 4 background tints to give the grid visual rhythm.
  const tints = [
    { bg: '#fff', border: '#E9E8E7', accent: '#6A1CF6' },
    { bg: '#F2E9FF', border: '#E8DAFF', accent: '#6A1CF6' },
    { bg: '#FBFAF7', border: '#E9E8E7', accent: '#1A1A1A' },
    { bg: '#fff', border: '#E9E8E7', accent: '#5F4200' },
  ]
  const tint = tints[index % tints.length]

  return (
    <Link
      to={`/collections/${id}`}
      style={{
        position: 'relative',
        padding: 24,
        background: tint.bg,
        border: `1px solid ${tint.border}`,
        borderRadius: 18,
        textAlign: 'left',
        textDecoration: 'none',
        cursor: 'pointer',
        minHeight: 160,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 14,
        transition: 'box-shadow 0.2s ease, transform 0.2s ease',
        fontFamily: 'inherit',
        color: '#1A1A1A',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.boxShadow = '0 10px 28px rgba(15,14,18,0.08)'
        e.currentTarget.style.transform = 'translateY(-2px)'
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.boxShadow = 'none'
        e.currentTarget.style.transform = 'translateY(0)'
      }}
    >
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 12,
          background: tint.accent,
          color: tint.accent === '#1A1A1A' ? '#CAFD00' : '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Bookmark size={18} aria-hidden="true" />
      </div>
      <div>
        <div
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 800,
            fontSize: 20,
            color: '#1A1A1A',
            letterSpacing: '-0.01em',
            lineHeight: 1.2,
          }}
        >
          {name}
        </div>
        <div
          style={{
            marginTop: 4,
            fontFamily: 'var(--font-mono)',
            fontSize: 10,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: '#52525B',
          }}
        >
          {count} {count === 1 ? 'joke' : 'jokes'}
          {isDefault && ' · Default'}
        </div>
      </div>
    </Link>
  )
}

function CollectionsEmpty({ searching }: { searching: boolean }) {
  return (
    <div style={PANEL_STYLE}>
      <p style={PANEL_TITLE_STYLE}>
        {searching ? (
          <>
            No collections match <em className="wink">that.</em>
          </>
        ) : (
          <>
            Your <em className="wink">first</em> collection awaits.
          </>
        )}
      </p>
      <p style={PANEL_TEXT_STYLE}>
        {searching
          ? 'Try a shorter search, or create a new collection.'
          : 'Group your saved jokes into themes, like "Office-safe" or "Wedding speech", so you can find them later.'}
      </p>
      <Link
        to="/collections"
        className="btn-flow-ghost"
        style={{ display: 'inline-flex', marginTop: 16, height: 44, fontSize: 14, textDecoration: 'none' }}
      >
        <Plus size={14} aria-hidden="true" /> Create collection
      </Link>
    </div>
  )
}

function SavesEmpty({ searching }: { searching: boolean }) {
  if (searching) {
    return (
      <div style={PANEL_STYLE}>
        <p style={PANEL_TITLE_STYLE}>
          Nothing saved matches <em className="wink">that.</em>
        </p>
        <p style={PANEL_TEXT_STYLE}>Try a shorter search.</p>
      </div>
    )
  }
  return (
    <div style={PANEL_STYLE}>
      <p style={PANEL_TITLE_STYLE}>Nothing saved yet.</p>
      <p style={PANEL_TEXT_STYLE}>Tap Save on any joke to keep it here.</p>
      <Link
        to="/explore"
        className="btn-flow-primary"
        style={{ display: 'inline-flex', marginTop: 16, height: 44, fontSize: 14, textDecoration: 'none' }}
      >
        Browse Explore <ArrowRight size={14} aria-hidden="true" />
      </Link>
    </div>
  )
}
