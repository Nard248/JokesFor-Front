import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const mockMutate = vi.fn()
type UpdateState = {
  mutate: typeof mockMutate
  isPending: boolean
  isError: boolean
  isSuccess: boolean
  error: unknown
}
type IdentityState = { data: unknown; isLoading: boolean }

let updateState: UpdateState
let identityState: IdentityState

vi.mock('@/features/profile', () => ({
  usePublicIdentity: () => identityState,
  useUpdateIdentity: () => updateState,
}))

import { PublicIdentityEditor } from './PublicIdentityEditor'

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  updateState = { mutate: mockMutate, isPending: false, isError: false, isSuccess: false, error: null }
  identityState = {
    data: { display_name: 'Pun Queen', handle: 'punqueen', name: 'Pun Queen', username: '@punqueen' },
    isLoading: false,
  }
})

describe('PublicIdentityEditor', () => {
  it('seeds inputs and preview from the loaded identity', () => {
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    expect((screen.getByTestId('identity-display-name') as HTMLInputElement).value).toBe('Pun Queen')
    expect((screen.getByTestId('identity-handle') as HTMLInputElement).value).toBe('punqueen')
    expect(screen.getByTestId('identity-preview').textContent).toBe('@punqueen')
  })

  it('normalizes the handle preview (trim + lowercase + @) as the user types', () => {
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    fireEvent.change(screen.getByTestId('identity-handle'), { target: { value: '  CoolCee  ' } })
    expect(screen.getByTestId('identity-preview').textContent).toBe('@coolcee')
  })

  it('Save calls the mutation with trimmed display_name + handle (backend normalizes case)', () => {
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    fireEvent.change(screen.getByTestId('identity-display-name'), { target: { value: '  Cee  ' } })
    fireEvent.change(screen.getByTestId('identity-handle'), { target: { value: '  CoolCee  ' } })
    fireEvent.click(screen.getByTestId('identity-save'))
    expect(mockMutate).toHaveBeenCalledWith(
      { display_name: 'Cee', handle: 'CoolCee' },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    )
  })

  it('keeps the edits until the save succeeds, then shows the saved identity', () => {
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    const name = screen.getByTestId('identity-display-name') as HTMLInputElement
    fireEvent.change(name, { target: { value: 'Draft name' } })
    fireEvent.click(screen.getByTestId('identity-save'))
    // Pending / failed save: the user's text is not thrown away.
    expect(name.value).toBe('Draft name')
    // Success: the draft is dropped and the inputs show the cached identity.
    const [, options] = mockMutate.mock.calls[0] as [unknown, { onSuccess: () => void }]
    act(() => options.onSuccess())
    expect(name.value).toBe('Pun Queen')
  })

  // QA-018 (r1a v2): '    ' was trimmed to '' and saved, showing 'Saved.'.
  it('refuses a display name of only spaces without sending it, linked to the field', () => {
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    const name = screen.getByTestId('identity-display-name')
    fireEvent.change(name, { target: { value: '    ' } })
    fireEvent.click(screen.getByTestId('identity-save'))
    expect(mockMutate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent("Display name can't be blank.")
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription("Display name can't be blank.")
    // Typing again clears it.
    fireEvent.change(name, { target: { value: 'Cee' } })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('renders the backend validation error (e.g. handle taken)', () => {
    updateState = {
      ...updateState,
      isError: true,
      error: { response: { data: { handle: ['That handle is already taken.'] } } },
    }
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    expect(screen.getByTestId('identity-error').textContent).toContain('already taken')
  })

  it('links a handle error to the Handle input (aria-invalid + aria-describedby)', () => {
    updateState = {
      ...updateState,
      isError: true,
      error: { response: { data: { handle: ['That handle is reserved. Please pick another one.'] } } },
    }
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    const handleInput = screen.getByTestId('identity-handle')
    const errorEl = screen.getByTestId('identity-error')
    expect(handleInput.getAttribute('aria-invalid')).toBe('true')
    expect(handleInput.getAttribute('aria-describedby')).toBe(errorEl.id)
    expect(screen.getByTestId('identity-display-name').getAttribute('aria-invalid')).toBeNull()
  })

  it('links a display-name error to the Display name input', () => {
    updateState = {
      ...updateState,
      isError: true,
      error: { response: { data: { display_name: ["Display name can't be blank."] } } },
    }
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    const nameInput = screen.getByTestId('identity-display-name')
    expect(nameInput.getAttribute('aria-invalid')).toBe('true')
    expect(nameInput.getAttribute('aria-describedby')).toBe(screen.getByTestId('identity-error').id)
    expect(screen.getByTestId('identity-handle').getAttribute('aria-invalid')).toBeNull()
  })

  it('renders a success confirmation after saving', () => {
    updateState = { ...updateState, isSuccess: true }
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    expect(screen.getByTestId('identity-success').textContent).toContain('Saved')
  })

  it('shows a loading state while the identity is fetching', () => {
    identityState = { data: undefined, isLoading: true }
    render(<PublicIdentityEditor />, { wrapper: makeWrapper() })
    expect(screen.getByText(/Loading your public identity/)).toBeTruthy()
  })
})
