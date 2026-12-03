import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { BlockedUser } from '@/lib/api'

const mockBlock = vi.fn()
const mockBlockReset = vi.fn()
const mockUnblock = vi.fn()
let blocks: BlockedUser[]
vi.mock('@/features/moderation', () => ({
  useMyBlocks: () => ({ data: blocks }),
  useBlockUser: () => ({ mutate: mockBlock, reset: mockBlockReset, isPending: false, isError: false }),
  useUnblockUser: () => ({ mutate: mockUnblock, isPending: false }),
}))

let isAuthenticated = true
vi.mock('@/features/auth/store', () => ({
  useAuthStore: (selector: (s: { isAuthenticated: boolean }) => unknown) => selector({ isAuthenticated }),
}))

vi.mock('@/hooks/useBreakpoint', () => ({ useBreakpoint: () => ({ isMobile: true }) }))

const mockToast = vi.fn()
vi.mock('@/components/ui/toast', async () => {
  const React = await import('react')
  return { ToastContext: React.createContext({ toast: (...a: unknown[]) => mockToast(...a) }) }
})

const mockNavigate = vi.fn()
vi.mock('react-router', async (importOriginal) => {
  const original = await importOriginal<typeof import('react-router')>()
  return { ...original, useNavigate: () => mockNavigate }
})

import { BlockButton } from './BlockButton'

const maya: BlockedUser = { id: 3450, name: 'Maya Okafor', username: '@mayaokafor' }

beforeEach(() => {
  vi.clearAllMocks()
  blocks = []
  isAuthenticated = true
})

// SWARM-018: one tap used to POST /users/<id>/block/ immediately.
describe('BlockButton', () => {
  it('opens a confirmation naming the user and sends nothing before confirm', () => {
    render(<BlockButton user={maya} />)
    fireEvent.click(screen.getByTestId('block-button'))
    expect(screen.getByRole('dialog', { name: 'Block @mayaokafor?' })).toBeTruthy()
    expect(screen.getByText(/You won.t see each other.s jokes/)).toBeTruthy()
    expect(mockBlock).not.toHaveBeenCalled()
  })

  it('Cancel closes the dialog and never blocks', () => {
    render(<BlockButton user={maya} />)
    fireEvent.click(screen.getByTestId('block-button'))
    fireEvent.click(screen.getByTestId('block-cancel'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mockBlock).not.toHaveBeenCalled()
  })

  it('confirming blocks the user and then calls onBlocked', () => {
    const onBlocked = vi.fn()
    mockBlock.mockImplementation((_user, opts) => opts?.onSuccess?.())
    render(<BlockButton user={maya} onBlocked={onBlocked} />)
    fireEvent.click(screen.getByTestId('block-button'))
    fireEvent.click(screen.getByTestId('block-confirm'))
    expect(mockBlock).toHaveBeenCalledTimes(1)
    expect(mockBlock.mock.calls[0][0]).toEqual(maya)
    expect(onBlocked).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    // 3.4 system status: the redirect away is not the only feedback.
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringMatching(/You blocked @mayaokafor/), variant: 'success' }),
    )
  })

  it('adds the @ when the handle arrives without one', () => {
    render(<BlockButton user={{ id: 1, name: 'Theo', username: 'theo' }} />)
    fireEvent.click(screen.getByTestId('block-button'))
    expect(screen.getByRole('dialog', { name: 'Block @theo?' })).toBeTruthy()
  })

  it('unblocking stays a single tap (not destructive)', () => {
    blocks = [maya]
    render(<BlockButton user={maya} />)
    fireEvent.click(screen.getByText('Unblock'))
    expect(mockUnblock).toHaveBeenCalledWith(3450)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('anonymous viewers are sent to /login with no dialog', () => {
    isAuthenticated = false
    render(<BlockButton user={maya} />)
    fireEvent.click(screen.getByTestId('block-button'))
    expect(mockNavigate).toHaveBeenCalledWith('/login')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mockBlock).not.toHaveBeenCalled()
  })
})
