import { afterEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useToast } from './toast'
import { ToastProvider } from './toast-provider'

function Trigger() {
  const { toast } = useToast()
  return <button onClick={() => toast({ message: 'Sent for review.' })}>fire</button>
}

test('shows a toast when triggered', async () => {
  const user = userEvent.setup()
  render(<ToastProvider><Trigger /></ToastProvider>)
  await user.click(screen.getByText('fire'))
  expect(screen.getByText('Sent for review.')).toBeInTheDocument()
})

test('useToast throws outside provider', () => {
  function Bad() { useToast(); return null }
  expect(() => render(<Bad />)).toThrow(/ToastProvider/)
})

// MOB-013: the stack was a shrink-wrapped box centred with translateX(-50%) at
// top:16, so on a 320px phone a toast was ~154px wide and covered the header's
// logo and bell (and at 1440 the nav links). The container now spans the
// viewport with 16px insets, ignores clicks itself, and sits at the bottom --
// on phones above the tab bar.
function setViewport(mobile: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('max-width') ? mobile : !mobile,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

afterEach(() => {
  // @ts-expect-error -- remove the stub so other tests get the desktop default.
  delete window.matchMedia
})

test('toast container has left and right insets and passes clicks through', async () => {
  const user = userEvent.setup()
  render(<ToastProvider><Trigger /></ToastProvider>)
  await user.click(screen.getByText('fire'))

  const region = screen.getByRole('region', { name: 'Notifications' })
  expect(region.style.left).toBe('16px')
  expect(region.style.right).toBe('16px')
  expect(region.style.transform).toBe('')
  expect(region.style.pointerEvents).toBe('none')
  expect(screen.getByText('Sent for review.').style.pointerEvents).toBe('auto')
})

test('on phones toasts are full width and anchored above the tab bar, not over the header', async () => {
  setViewport(true)
  const user = userEvent.setup()
  render(<ToastProvider><Trigger /></ToastProvider>)
  await user.click(screen.getByText('fire'))

  const region = screen.getByRole('region', { name: 'Notifications' })
  expect(region.style.top).toBe('')
  expect(region.style.bottom).toContain('64px')
  expect(region.style.bottom).toContain('var(--consent-h, 0px)')
  expect(region.style.alignItems).toBe('stretch')
})

test('on wider screens toasts are a centred column at the bottom, clear of the header nav', async () => {
  setViewport(false)
  const user = userEvent.setup()
  render(<ToastProvider><Trigger /></ToastProvider>)
  await user.click(screen.getByText('fire'))

  const region = screen.getByRole('region', { name: 'Notifications' })
  expect(region.style.top).toBe('')
  expect(region.style.bottom).toContain('var(--consent-h, 0px)')
  expect(region.style.bottom).not.toContain('64px')
  expect(region.style.alignItems).toBe('center')
})
