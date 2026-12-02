import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }))

vi.mock('@/features/auth', () => ({
  useLogin: () => ({ mutate, isPending: false }),
}))

vi.mock('@/features/auth/google-oauth', () => ({
  getGoogleAuthUrl: () => 'https://example.com/oauth',
  clearSignupDob: () => {},
}))

import { LoginPage } from './LoginPage'

/** Make the next login attempt fail with a 400 carrying `data`. */
function failLoginWith(data: unknown) {
  mutate.mockImplementation((_vars: unknown, opts: { onError: (err: unknown) => void }) =>
    opts.onError({ response: { status: 400, data } }),
  )
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <LoginPage />
    </MemoryRouter>,
  )
}

describe('LoginPage — no fabricated stats', () => {
  it('does not render the invented reader/library/streak metrics', () => {
    renderPage()
    expect(screen.queryByText(/312K daily readers/i)).toBeNull()
    expect(screen.queryByText(/Top 10% of readers/i)).toBeNull()
    expect(screen.queryByText(/14-day streak/i)).toBeNull()
    expect(screen.queryByText(/10K\+ jokes/i)).toBeNull()
  })

  it('replaces the streak nudge with honest copy', () => {
    renderPage()
    expect(screen.getByText('Keep your streak alive.')).toBeTruthy()
    expect(screen.getByText('Sign in to pick up where you left off.')).toBeTruthy()
  })
})

describe('LoginPage — forgot password link (UXR-008)', () => {
  it('points to /forgot-password and navigates there', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<div>forgot-password-page</div>} />
        </Routes>
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: /forgot password/i })
    expect(link.getAttribute('href')).toBe('/forgot-password')
    fireEvent.click(link)
    expect(screen.getByText('forgot-password-page')).toBeTruthy()
  })
})

describe('LoginPage — labelled fields and field errors (A11Y-005)', () => {
  beforeEach(() => {
    mutate.mockReset()
  })

  it('gives the email and password inputs programmatic labels', () => {
    renderPage()
    expect(screen.getByLabelText('Email').getAttribute('type')).toBe('email')
    expect(screen.getByLabelText('Password').getAttribute('type')).toBe('password')
  })

  it('flags empty fields next to the input, focuses the first one and does not call the API', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /^sign in/i }))
    const emailInput = screen.getByLabelText('Email')
    expect(emailInput.getAttribute('aria-invalid')).toBe('true')
    const describedBy = emailInput.getAttribute('aria-describedby') ?? ''
    expect(document.getElementById(describedBy.split(' ')[0])?.textContent).toBe('Enter your email address.')
    expect(screen.getByText('Enter your password.')).toBeTruthy()
    expect(document.activeElement).toBe(emailInput)
    expect(mutate).not.toHaveBeenCalled()
  })

  it('shows server field errors under the matching input', () => {
    failLoginWith({ password: ['This field may not be blank.'] })
    renderPage()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@showcase.invalid' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: /^sign in/i }))
    const passwordInput = screen.getByLabelText('Password')
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true')
    expect(passwordInput.getAttribute('aria-describedby')).toContain(`${passwordInput.id}-error`)
    expect(screen.getByText('This field may not be blank.')).toBeTruthy()
    expect(screen.queryByText(/^Password:/)).toBeNull()
  })
})
