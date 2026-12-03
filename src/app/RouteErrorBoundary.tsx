/**
 * Router-level error element (PERF-001).
 *
 * Most pages are now code-split (route `lazy` in routeConfig.tsx). After a
 * deploy, a tab that was opened on the previous build still references the old
 * hashed chunk names, which no longer exist on the server — the dynamic import
 * rejects with "Failed to fetch dynamically imported module" (Chrome),
 * "Importing a module script failed" (Safari) or "error loading dynamically
 * imported module" (Firefox). A single full reload fetches the new index.html
 * and fixes it, so we do that once per session. A sessionStorage flag stops a
 * reload loop when the chunk is genuinely unreachable (offline, broken deploy):
 * the second failure shows a friendly error with a manual Reload button.
 *
 * Any other uncaught route error lands here too, instead of react-router's
 * developer-only "Unexpected Application Error!" screen.
 */
import { useEffect, useState } from 'react'
import { useRouteError } from 'react-router'
import { Button } from '@/components/ui/button'

const CHUNK_RELOAD_KEY = 'chunk-reload'

const CHUNK_ERROR_PATTERN =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i

function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const { name, message } = error as { name?: unknown; message?: unknown }
  if (name === 'ChunkLoadError') return true
  return typeof message === 'string' && CHUNK_ERROR_PATTERN.test(message)
}

function hasReloadedForChunk(): boolean {
  try {
    return sessionStorage.getItem(CHUNK_RELOAD_KEY) !== null
  } catch {
    // Storage blocked: treat as "already tried" so we can never loop.
    return true
  }
}

function markReloadedForChunk() {
  try {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()))
  } catch {
    // ignore — hasReloadedForChunk() already fails safe
  }
}

function clearChunkReloadMark() {
  try {
    sessionStorage.removeItem(CHUNK_RELOAD_KEY)
  } catch {
    // ignore
  }
}

function defaultReload() {
  window.location.reload()
}

interface RouteErrorBoundaryProps {
  /** Injected in tests; defaults to a full page reload. */
  onReload?: () => void
}

export function RouteErrorBoundary({ onReload = defaultReload }: RouteErrorBoundaryProps) {
  const error = useRouteError()
  const chunkError = isChunkLoadError(error)
  // Decided once per mount: auto-reload only on the first chunk failure.
  const [autoReload] = useState(() => chunkError && !hasReloadedForChunk())

  useEffect(() => {
    if (!autoReload) return
    markReloadedForChunk()
    onReload()
  }, [autoReload, onReload])

  if (autoReload) {
    return (
      <div role="status" style={{ minHeight: '100vh', background: 'var(--color-flow-bg)' }}>
        <span className="sr-only">Loading the latest version…</span>
      </div>
    )
  }

  const handleReload = () => {
    // An explicit user retry earns one more automatic attempt.
    clearChunkReloadMark()
    onReload()
  }

  return (
    <main
      style={{
        minHeight: '100vh',
        background: 'var(--color-flow-bg)',
        color: 'var(--color-flow-ink)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 20px',
        textAlign: 'center',
      }}
    >
      <div role="alert" style={{ maxWidth: 440 }}>
        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 800,
            fontSize: 28,
            lineHeight: 1.2,
            margin: '0 0 12px',
          }}
        >
          {chunkError ? 'This page couldn’t load' : 'Something went wrong'}
        </h1>
        <p style={{ fontSize: 16, lineHeight: 1.5, color: 'var(--color-text-secondary)', margin: '0 0 24px' }}>
          {chunkError
            ? 'JokesFor was updated or your connection dropped while the page was loading. Reload to get the latest version.'
            : 'This page hit an unexpected error. Reload to try again, or go back to the home page.'}
        </p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
        <Button variant="pill" size="xl" type="button" onClick={handleReload}>
          Reload page
        </Button>
        {/* Plain <a>: a full navigation also recovers from a stale build. */}
        <Button variant="pill-outline" size="xl" asChild>
          <a href="/">Go to home page</a>
        </Button>
      </div>
    </main>
  )
}
