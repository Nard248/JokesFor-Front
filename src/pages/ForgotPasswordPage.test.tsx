import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const { requestReset, confirmReset } = vi.hoisted(() => ({
  requestReset: vi.fn(),
  confirmReset: vi.fn(),
}))

vi.mock('@/features/auth', () => ({
  usePasswordReset: () => ({ mutate: requestReset, isPending: false }),
  usePasswordResetConfirm: () => ({ mutate: confirmReset, isPending: false }),
}))

import { ForgotPasswordPage } from './ForgotPasswordPage'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ForgotPasswordPage />
    </MemoryRouter>,
  )
}

type MutateOpts = { onError: (err: unknown) => void }

beforeEach(() => {
  requestReset.mockReset()
  confirmReset.mockReset()
})

describe('ForgotPasswordPage — labelled fields (A11Y-005)', () => {
  it('labels the email input on the request step and links the error to it', () => {
    requestReset.mockImplementation((_vars: unknown, opts: MutateOpts) =>
      opts.onError({ response: { status: 400, data: { email: ['Enter a valid email address.'] } } }),
    )
    renderAt('/forgot-password')
    const email = screen.getByLabelText('Email')
    fireEvent.change(email, { target: { value: 'sam@showcase.invalid' } })
    fireEvent.click(screen.getByRole('button', { name: /send reset link/i }))

    expect(email.getAttribute('aria-invalid')).toBe('true')
    const describedBy = email.getAttribute('aria-describedby') ?? ''
    expect(document.getElementById(describedBy)?.textContent).toBe('Enter a valid email address.')
  })

  it('labels both password inputs on the reset step', () => {
    renderAt('/reset-password?uid=MQ&token=abc-123')
    expect(screen.getByLabelText('New password').getAttribute('type')).toBe('password')
    expect(screen.getByLabelText('Confirm password').getAttribute('type')).toBe('password')
  })
})
