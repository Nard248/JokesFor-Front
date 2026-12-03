import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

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
    <HelmetProvider>
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    </HelmetProvider>,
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

  it('replaces the streak nudge with honest, neutral copy', () => {
    renderPage()
    // COPY-018: first-time visitors (QR, or bounced here by a sign-in gate)
    // have no streak to keep, so the nudge describes what an account keeps.
    expect(screen.queryByText(/streak/i)).toBeNull()
    expect(screen.getByText('Your jokes, on every device.')).toBeTruthy()
    expect(screen.getByText('Saved jokes, follows and drafts stay with your account.')).toBeTruthy()
  })
})

describe('LoginPage — forgot password link (UXR-008)', () => {
  it('points to /forgot-password and navigates there', () => {
    render(
      <HelmetProvider>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<div>forgot-password-page</div>} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>,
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
    // Announced: focus may already be on the email field, so a focus move
    // alone would not read the message.
    expect(screen.getAllByRole('alert').map((el) => el.textContent)).toEqual([
      'Enter your email address.',
      'Enter your password.',
    ])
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

describe('LoginPage — plain-language sign-in errors (COPY-005)', () => {
  beforeEach(() => {
    mutate.mockReset()
  })

  function submit(emailValue = 'sam@showcase.invalid', passwordValue = 'wrong-password') {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: emailValue } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: passwordValue } })
    fireEvent.click(screen.getByRole('button', { name: /^sign in/i }))
  }

  it('maps the dj-rest-auth credentials error to plain copy with a reset link', () => {
    failLoginWith({ non_field_errors: ['Unable to log in with provided credentials.'] })
    renderPage()
    submit()
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe(
      "That email and password don't match. Try again or reset your password.",
    )
    expect(alert.textContent).not.toMatch(/Unable to log in/)
    const reset = screen.getByRole('link', { name: 'reset your password' })
    expect(reset.getAttribute('href')).toBe('/forgot-password')
    expect(document.activeElement).toBe(screen.getByLabelText('Password'))
  })

  // COPY-005 (r1a v2): allauth's raw "E-mail is not verified." had no way forward.
  it('explains an unverified account and links to verification for that email', () => {
    failLoginWith({ non_field_errors: ['E-mail is not verified.'] })
    renderPage()
    submit('new+student@overnight.invalid')
    const alert = screen.getByRole('alert')
    expect(alert.textContent).not.toMatch(/E-mail is not verified/)
    expect(alert.textContent).toMatch(/isn't verified yet/)
    expect(screen.getByRole('link', { name: 'verify your email' }).getAttribute('href')).toBe(
      '/verify-email?email=new%2Bstudent%40overnight.invalid',
    )
  })

  it('passes other non-field messages through unchanged', () => {
    failLoginWith({ non_field_errors: ['Request was throttled.'] })
    renderPage()
    submit()
    expect(screen.getByRole('alert').textContent).toBe('Request was throttled.')
  })

  it('tells the user to check the connection when there is no response', () => {
    mutate.mockImplementation((_vars: unknown, opts: { onError: (err: unknown) => void }) =>
      opts.onError({ message: 'Network Error' }),
    )
    renderPage()
    submit()
    expect(screen.getByRole('alert').textContent).toMatch(/couldn't reach JokesFor/)
  })
})

describe('LoginPage — neutral heading, no delivery-time promise (COPY-018, COPY-008)', () => {
  it('greets every visitor with "Sign in to JokesFor", not "Welcome back"', () => {
    renderPage()
    expect(screen.getByText('Sign in to JokesFor')).toBeTruthy()
    expect(screen.queryByText(/welcome back/i)).toBeNull()
  })

  it('does not promise a 9:00 AM update', () => {
    renderPage()
    expect(screen.queryByText(/9:00/)).toBeNull()
  })
})

describe('LoginPage — page heading and title (A11Y-014)', () => {
  it('has exactly one h1, the sign-in heading, and a specific document title', async () => {
    renderPage()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toBe('Sign in to JokesFor')
    await waitFor(() => expect(document.title).toBe('Sign in · JokesFor'))
  })
})

describe('LoginPage — format count matches the product (COPY-004)', () => {
  it('says nine formats, not six', () => {
    renderPage()
    expect(screen.queryByText(/six formats/i)).toBeNull()
    expect(screen.getByText('Nine formats')).toBeTruthy()
  })
})

describe('LoginPage — validated returnTo (ONB-1, D-06)', () => {
  beforeEach(() => {
    mutate.mockReset()
    mutate.mockImplementation((_vars: unknown, opts: { onSuccess: () => void }) => opts.onSuccess())
  })

  function renderAt(url: string) {
    return render(
      <HelmetProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/explore" element={<div>explore-page</div>} />
            <Route path="/flow-canvas" element={<div>home-page</div>} />
            <Route path="*" element={<div>other-page</div>} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>,
    )
  }

  function signIn() {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@showcase.invalid' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Showcase-2026!' } })
    fireEvent.click(screen.getByRole('button', { name: /^sign in/i }))
  }

  it('returns to a safe local returnTo after signing in', () => {
    renderAt('/login?returnTo=%2Fexplore')
    signIn()
    expect(screen.getByText('explore-page')).toBeTruthy()
  })

  it('ignores a protocol-relative returnTo and lands on the home feed', () => {
    renderAt('/login?returnTo=%2F%2Fevil.com')
    signIn()
    expect(screen.getByText('home-page')).toBeTruthy()
  })

  it('ignores an absolute-URL returnTo and lands on the home feed', () => {
    renderAt('/login?returnTo=https%3A%2F%2Fevil.com')
    signIn()
    expect(screen.getByText('home-page')).toBeTruthy()
  })

  it('keeps a safe returnTo on the Create account link', () => {
    renderAt('/login?returnTo=%2Fexplore')
    const link = screen.getByRole('link', { name: /create an account/i })
    expect(link.getAttribute('href')).toBe('/register?returnTo=%2Fexplore')
  })

  it('drops an unsafe returnTo from the Create account link', () => {
    renderAt('/login?returnTo=%2F%2Fevil.com')
    const link = screen.getByRole('link', { name: /create an account/i })
    expect(link.getAttribute('href')).toBe('/register')
  })
})

describe('LoginPage — friendly per-account throttle message (AUTH-5, D-15)', () => {
  beforeEach(() => {
    mutate.mockReset()
  })

  it('reads the wait from Retry-After (DWP-03: "a few minutes" was wrong for an hour-long lock)', () => {
    mutate.mockImplementation((_vars: unknown, opts: { onError: (err: unknown) => void }) =>
      opts.onError({ response: { status: 429, headers: { 'retry-after': '300' }, data: {} } }),
    )
    renderPage()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@showcase.invalid' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'pw' } })
    fireEvent.click(screen.getByRole('button', { name: /^sign in/i }))
    expect(screen.getByRole('alert')).toHaveTextContent('Try again in about 5 minutes.')
  })

  it('maps a 429 to plain copy with a reset link instead of the raw DRF message', () => {
    mutate.mockImplementation((_vars: unknown, opts: { onError: (err: unknown) => void }) =>
      opts.onError({
        response: { status: 429, data: { detail: 'Request was throttled. Expected available in 3412 seconds.' } },
      }),
    )
    renderPage()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'sam@showcase.invalid' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } })
    fireEvent.click(screen.getByRole('button', { name: /^sign in/i }))
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe(
      // 3412 s left: the copy names the real wait, not "a few minutes".
      'Too many sign-in attempts for this account. Try again in about an hour. Forgot your password? Reset it now and sign in with the new one when the wait is over.',
    )
    expect(alert.textContent).not.toMatch(/throttled|seconds/i)
    // DWP-03 r2: a reset does not lift the lock, so the copy must not offer
    // it as the alternative to waiting (it looped back to this message).
    expect(alert.textContent).not.toMatch(/, or reset your password/)
    const reset = screen.getByRole('link', { name: 'Reset it' })
    expect(reset.getAttribute('href')).toBe('/forgot-password')
  })
})
