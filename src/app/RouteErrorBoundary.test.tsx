/**
 * RouteErrorBoundary (PERF-001): a failed lazy-route chunk (stale build after
 * a deploy) reloads the page exactly once per session; a second failure shows
 * a friendly error with a manual Reload button instead of looping.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { RouteErrorBoundary } from './RouteErrorBoundary'

const CHUNK_MESSAGE =
  'Failed to fetch dynamically imported module: http://localhost:5310/assets/BillingPage-abc123.js'

function renderFailingRoute(error: unknown, onReload: () => void) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        errorElement: <RouteErrorBoundary onReload={onReload} />,
        children: [
          {
            path: 'lazy',
            lazy: async () => {
              throw error
            },
          },
        ],
      },
    ],
    { initialEntries: ['/lazy'] },
  )
  return render(<RouterProvider router={router} />)
}

beforeEach(() => {
  sessionStorage.clear()
})

describe('RouteErrorBoundary — chunk-load failures', () => {
  it('reloads once on the first chunk-load error and marks the session', async () => {
    const onReload = vi.fn()
    renderFailingRoute(new TypeError(CHUNK_MESSAGE), onReload)

    expect(await screen.findByRole('status')).toBeInTheDocument()
    expect(onReload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('chunk-reload')).not.toBeNull()
    // No error UI flashes while the reload is in flight.
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('renders the fallback (no second automatic reload) when the chunk fails again', async () => {
    sessionStorage.setItem('chunk-reload', String(Date.now()))
    const onReload = vi.fn()
    renderFailingRoute(new TypeError(CHUNK_MESSAGE), onReload)

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn.t load/i)
    expect(onReload).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /reload page/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /home page/i })).toHaveAttribute('href', '/')
  })

  it('recognises the Safari and Firefox chunk-error messages', async () => {
    for (const message of [
      'Importing a module script failed.',
      'error loading dynamically imported module: /assets/x.js',
    ]) {
      sessionStorage.clear()
      const onReload = vi.fn()
      const { unmount } = renderFailingRoute(new TypeError(message), onReload)
      await screen.findByRole('status')
      expect(onReload).toHaveBeenCalledTimes(1)
      unmount()
    }
  })

  it('the Reload button clears the guard and reloads', async () => {
    sessionStorage.setItem('chunk-reload', String(Date.now()))
    const onReload = vi.fn()
    renderFailingRoute(new TypeError(CHUNK_MESSAGE), onReload)

    await userEvent.click(await screen.findByRole('button', { name: /reload page/i }))
    expect(onReload).toHaveBeenCalledTimes(1)
    expect(sessionStorage.getItem('chunk-reload')).toBeNull()
  })
})

describe('RouteErrorBoundary — other route errors', () => {
  it('shows a human-readable error (no stack trace) and never auto-reloads', async () => {
    const onReload = vi.fn()
    renderFailingRoute(new Error('Cannot read properties of undefined (reading "x")'), onReload)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/something went wrong/i)
    expect(alert).not.toHaveTextContent(/cannot read properties/i)
    expect(onReload).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('chunk-reload')).toBeNull()
  })
})
