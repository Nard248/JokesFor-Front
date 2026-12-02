import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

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
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <ForgotPasswordPage />
      </MemoryRouter>
    </HelmetProvider>,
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

describe('ForgotPasswordPage — page heading and title (A11Y-014)', () => {
  it('request step has one h1 and its own document title', async () => {
    renderAt('/forgot-password')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    await waitFor(() => expect(document.title).toBe('Reset your password · JokesFor'))
  })

  it('reset step has one h1, its own title, and never puts the token in the canonical URL', async () => {
    renderAt('/reset-password?uid=MQ&token=secret-token-123')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    await waitFor(() => expect(document.title).toBe('Choose a new password · JokesFor'))
    expect(document.head.innerHTML).not.toContain('secret-token-123')
  })
})

describe('ResetPasswordForm — shows the real reason a reset failed (SWARM-022)', () => {
  function submitReset(pw: string, again = pw) {
    renderAt('/reset-password?uid=MQ&token=abc-123')
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: pw } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: again } })
    fireEvent.click(screen.getByRole('button', { name: /save new password/i }))
  }

  function failResetWith(data: unknown) {
    confirmReset.mockImplementation((_vars: unknown, opts: MutateOpts) =>
      opts.onError({ response: { status: 400, data } }),
    )
  }

  it('a new_password2 400 shows the validator messages under the field, not "link may have expired"', () => {
    failResetWith({
      new_password2: ['This password is too common.', 'This password is entirely numeric.'],
    })
    submitReset('12345678')

    expect(screen.getByText('This password is too common.')).toBeTruthy()
    expect(screen.getByText('This password is entirely numeric.')).toBeTruthy()
    expect(screen.queryByText(/link may have expired/i)).toBeNull()
    expect(screen.queryByText(/invalid or has expired/i)).toBeNull()

    const pw = screen.getByLabelText('New password')
    expect(pw.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(pw.getAttribute('aria-describedby') ?? '')?.textContent).toContain(
      'This password is too common.',
    )
    expect(document.activeElement).toBe(pw)
  })

  it('new_password1 errors are shown too', () => {
    failResetWith({ new_password1: ['This password is too short.'] })
    submitReset('abcdefgh')
    expect(screen.getByText('This password is too short.')).toBeTruthy()
    expect(screen.queryByText(/link may have expired/i)).toBeNull()
  })

  it('a token or uid error says the link is bad and links to a new request', () => {
    failResetWith({ token: ['Invalid value'] })
    submitReset('a-Strong-pass-2026')
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe('This reset link is invalid or has expired. Request a new link.')
    expect(screen.getByRole('link', { name: 'Request a new link' }).getAttribute('href')).toBe('/forgot-password')
    expect(screen.queryByText('Invalid value')).toBeNull()
  })

  it('client-side checks are attached to the field they are about and skip the API', () => {
    submitReset('short')
    expect(screen.getByLabelText('New password').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Password must be at least 8 characters.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'long-enough-1' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'long-enough-2' } })
    fireEvent.click(screen.getByRole('button', { name: /save new password/i }))
    const confirmInput = screen.getByLabelText('Confirm password')
    expect(confirmInput.getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText("Passwords don't match.")).toBeTruthy()
    expect(document.activeElement).toBe(confirmInput)
    expect(confirmReset).not.toHaveBeenCalled()
  })
})
