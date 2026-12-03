import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@/components/ui/toast-provider'
import { vi, describe, beforeEach } from 'vitest'

const mockVerify = vi.fn()
const mockResend = vi.fn()
const mockUpdateIdentity = vi.fn()
const verifyState = { isPending: false }
vi.mock('@/features/auth', async (orig) => ({
  ...(await orig<typeof import('@/features/auth')>()),
  useVerifyEmail: () => ({ mutateAsync: mockVerify, isPending: verifyState.isPending }),
  useResendVerification: () => ({ mutate: mockResend, isPending: false }),
}))
// The chosen handle goes to the PROFILE identity endpoint, not to auth_user:
// `username` is the full email at registration and is not a public handle.
vi.mock('@/features/profile', async (orig) => ({
  ...(await orig<typeof import('@/features/profile')>()),
  useUpdateIdentity: () => ({ mutateAsync: mockUpdateIdentity, isPending: false }),
}))

import { VerifyEmailPage } from './VerifyEmailPage'

function renderAt(path: string) {
  const qc = new QueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/register" element={<div>register-page</div>} />
            <Route path="/flow" element={<div>onboarding-page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  verifyState.isPending = false
})

// r1a v2: while verifying, the button held only a spinner (no name, no busy state).
test('the Verify button keeps a name and reports busy while the code is checked', () => {
  verifyState.isPending = true
  renderAt('/verify-email?email=a%40b.com')
  const button = screen.getByRole('button', { name: 'Verifying…' })
  expect(button).toHaveAttribute('aria-busy', 'true')
  expect(button).toBeDisabled()
})

test('shows the email being verified', () => {
  renderAt('/verify-email?email=a%40b.com')
  expect(screen.getByText(/a@b\.com/)).toBeInTheDocument()
})

test('redirects to register when email param is missing', () => {
  renderAt('/verify-email')
  expect(screen.getByText('register-page')).toBeInTheDocument()
})

test('entering the correct code verifies and redirects', async () => {
  const user = userEvent.setup()
  mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
  renderAt('/verify-email?email=a%40b.com')
  await user.click(screen.getAllByRole('textbox')[0])
  await user.keyboard('135790')
  await waitFor(() => expect(mockVerify).toHaveBeenCalledWith({ email: 'a@b.com', code: '135790' }))
  await waitFor(() => expect(screen.getByText('onboarding-page')).toBeInTheDocument())
})

test('applies profile fields carried from registration after a successful verify', async () => {
  const user = userEvent.setup()
  mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
  mockUpdateIdentity.mockResolvedValue({})
  const qc = new QueryClient()
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter
          initialEntries={[
            { pathname: '/verify-email', search: '?email=a%40b.com', state: { firstName: 'Alex', handle: 'alexj' } },
          ]}
        >
          <Routes>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/flow" element={<div>onboarding-page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
  await user.click(screen.getAllByRole('textbox')[0])
  await user.keyboard('135790')
  // Name and handle are separate PATCHes so a rejected handle cannot drop
  // the name with it (QA-004).
  await waitFor(() => expect(mockUpdateIdentity).toHaveBeenCalledWith({ display_name: 'Alex' }))
  await waitFor(() => expect(mockUpdateIdentity).toHaveBeenCalledWith({ handle: 'alexj' }))
  expect(mockUpdateIdentity).toHaveBeenCalledTimes(2)
  await waitFor(() => expect(screen.getByText('onboarding-page')).toBeInTheDocument())
})

// QA-004: a taken/invalid handle used to discard the display name as well,
// silently. Now the name is still saved and the user is told where to fix
// the handle.
test('a 400 on the handle PATCH still saves display_name and shows a toast', async () => {
  const user = userEvent.setup()
  mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
  mockUpdateIdentity.mockImplementation(async (patch: { display_name?: string; handle?: string }) => {
    if (patch.handle !== undefined) {
      throw { response: { status: 400, data: { handle: ['That handle is already taken.'] } } }
    }
    return { display_name: patch.display_name }
  })
  const qc = new QueryClient()
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter
          initialEntries={[
            { pathname: '/verify-email', search: '?email=a%40b.com', state: { firstName: 'Verify Name', handle: 'taken_one' } },
          ]}
        >
          <Routes>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/flow" element={<div>onboarding-page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
  await user.click(screen.getAllByRole('textbox')[0])
  await user.keyboard('135790')
  await waitFor(() => expect(screen.getByText('onboarding-page')).toBeInTheDocument())
  expect(mockUpdateIdentity).toHaveBeenCalledWith({ display_name: 'Verify Name' })
  expect(mockUpdateIdentity).toHaveBeenCalledWith({ handle: 'taken_one' })
  expect(screen.getByText("We couldn't set your handle — you can change it in Settings.")).toBeInTheDocument()
  expect(screen.queryByText(/couldn't save your name/i)).not.toBeInTheDocument()
})

test('a profile-patch failure still lets the user into the app (best-effort)', async () => {
  const user = userEvent.setup()
  mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
  mockUpdateIdentity.mockRejectedValue(new Error('patch failed'))
  const qc = new QueryClient()
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter
          initialEntries={[
            { pathname: '/verify-email', search: '?email=a%40b.com', state: { firstName: 'Alex', handle: 'alexj' } },
          ]}
        >
          <Routes>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/flow" element={<div>onboarding-page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
  await user.click(screen.getAllByRole('textbox')[0])
  await user.keyboard('135790')
  await waitFor(() => expect(screen.getByText('onboarding-page')).toBeInTheDocument())
})

test('429 on verify locks the inputs and steers to resend', async () => {
  const user = userEvent.setup()
  mockVerify.mockRejectedValue({ response: { status: 429, data: { detail: 'Too many attempts. Request a new code.' } } })
  renderAt('/verify-email?email=a%40b.com')
  await user.click(screen.getAllByRole('textbox')[0])
  await user.keyboard('000000')
  expect(await screen.findByText(/too many attempts/i)).toBeInTheDocument()
  // inputs disabled after the lock
  for (const box of screen.getAllByRole('textbox') as HTMLInputElement[]) {
    expect(box).toBeDisabled()
  }
  expect(screen.queryByText('onboarding-page')).not.toBeInTheDocument()
})

test('wrong code shows an inline error and does not redirect', async () => {
  const user = userEvent.setup()
  mockVerify.mockRejectedValue({ response: { status: 400, data: { code: ['Incorrect code.'] } } })
  renderAt('/verify-email?email=a%40b.com')
  await user.click(screen.getAllByRole('textbox')[0])
  await user.keyboard('000000')
  expect(await screen.findByText('Incorrect code.')).toBeInTheDocument()
  expect(screen.queryByText('onboarding-page')).not.toBeInTheDocument()
})

// When sendFailed=1 the cooldown starts at 0, so the resend button is immediately clickable.
test('resend triggers the mutation and disables the button (cooldown)', async () => {
  const user = userEvent.setup()
  mockResend.mockImplementation((_email, opts) => opts?.onSuccess?.())
  renderAt('/verify-email?email=a%40b.com&sendFailed=1')
  const resendBtn = screen.getByRole('button', { name: /resend/i })
  expect(resendBtn).not.toBeDisabled()
  await user.click(resendBtn)
  expect(mockResend).toHaveBeenCalledWith('a@b.com', expect.any(Object))
  // After onSuccess fires, cooldown is reset to 45s — button becomes disabled
  expect(resendBtn).toBeDisabled()
})

// Without sendFailed, the page starts with a 45s cooldown because a code was
// just sent by registration.
test('resend button is disabled on mount (initial cooldown) and shows countdown', () => {
  renderAt('/verify-email?email=a%40b.com')
  const resendBtn = screen.getByRole('button', { name: /resend/i })
  expect(resendBtn).toBeDisabled()
  expect(resendBtn).toHaveTextContent(/\(45s\)/)
})

test('has its own page title (A11Y-014)', async () => {
  renderAt('/verify-email?email=a%40b.com')
  await waitFor(() => expect(document.title).toBe('Verify your email · JokesFor'))
})

test('Back and Resend are 44px touch targets (3.2)', () => {
  renderAt('/verify-email?email=a%40b.com')
  expect(screen.getByRole('button', { name: /back/i }).className).toContain('min-h-11')
  expect(screen.getByRole('button', { name: /resend/i }).className).toContain('min-h-11')
})

// ONB-1 / D-06: after the code is confirmed the new user returns to the page
// where the account was asked for, and onboarding is skipped.
function renderWithReturn(path: string) {
  const qc = new QueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/flow" element={<div>onboarding-page</div>} />
            <Route path="/explore" element={<div>explore-page</div>} />
            <Route path="/login" element={<LoginProbe />} />
            <Route path="*" element={<div>other-page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

function LoginProbe() {
  const location = useLocation()
  return <div>login-page {location.search}</div>
}

async function enterCode(user: ReturnType<typeof userEvent.setup>, code = '135790') {
  await user.click(screen.getAllByRole('textbox')[0])
  await user.keyboard(code)
}

describe('VerifyEmailPage — returnTo (ONB-1)', () => {
  beforeEach(() => sessionStorage.clear())

  test('a safe returnTo sends the verified user back there, skipping onboarding', async () => {
    const user = userEvent.setup()
    mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
    renderWithReturn('/verify-email?email=a%40b.com&returnTo=%2Fexplore')
    await enterCode(user)
    await waitFor(() => expect(screen.getByText('explore-page')).toBeInTheDocument())
    expect(screen.queryByText('onboarding-page')).not.toBeInTheDocument()
  })

  test('an unsafe returnTo falls back to onboarding at /flow', async () => {
    const user = userEvent.setup()
    mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
    renderWithReturn('/verify-email?email=a%40b.com&returnTo=%2F%2Fevil.com')
    await enterCode(user)
    await waitFor(() => expect(screen.getByText('onboarding-page')).toBeInTheDocument())
  })

  test('an already-verified email goes to sign-in with the safe returnTo kept', async () => {
    const user = userEvent.setup()
    mockVerify.mockRejectedValue({
      response: { status: 400, data: { detail: 'This email is already verified. Please log in.' } },
    })
    renderWithReturn('/verify-email?email=a%40b.com&returnTo=%2Fexplore')
    await enterCode(user)
    await waitFor(() => expect(screen.getByText('login-page ?returnTo=%2Fexplore')).toBeInTheDocument())
  })
})

describe('VerifyEmailPage — pending identity survives a reload', () => {
  beforeEach(() => sessionStorage.clear())

  test('restores the stashed name and handle when router state is gone', async () => {
    const user = userEvent.setup()
    mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
    mockUpdateIdentity.mockResolvedValue({})
    sessionStorage.setItem(
      'jokesfor-pending-identity',
      JSON.stringify({ email: 'a@b.com', firstName: 'Alex', handle: 'alexj' }),
    )
    // No router state: a hard refresh of /verify-email.
    renderWithReturn('/verify-email?email=a%40b.com')
    await enterCode(user)
    await waitFor(() => expect(mockUpdateIdentity).toHaveBeenCalledWith({ display_name: 'Alex' }))
    expect(mockUpdateIdentity).toHaveBeenCalledWith({ handle: 'alexj' })
    await waitFor(() => expect(screen.getByText('onboarding-page')).toBeInTheDocument())
    // Cleared once applied.
    expect(sessionStorage.getItem('jokesfor-pending-identity')).toBeNull()
  })

  test('ignores a stash written for a different email', async () => {
    const user = userEvent.setup()
    mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
    sessionStorage.setItem(
      'jokesfor-pending-identity',
      JSON.stringify({ email: 'someone@else.com', firstName: 'Other', handle: 'other' }),
    )
    renderWithReturn('/verify-email?email=a%40b.com')
    await enterCode(user)
    await waitFor(() => expect(screen.getByText('onboarding-page')).toBeInTheDocument())
    expect(mockUpdateIdentity).not.toHaveBeenCalled()
  })

  test("shows the server's reason when the display name is rejected", async () => {
    const user = userEvent.setup()
    mockVerify.mockResolvedValue({ user: { email: 'a@b.com' } })
    mockUpdateIdentity.mockRejectedValue({
      response: { status: 400, data: { display_name: ['Ensure this field has no more than 50 characters.'] } },
    })
    sessionStorage.setItem(
      'jokesfor-pending-identity',
      JSON.stringify({ email: 'a@b.com', firstName: 'A'.repeat(60) }),
    )
    renderWithReturn('/verify-email?email=a%40b.com')
    await enterCode(user)
    expect(
      await screen.findByText(
        "We couldn't save your name: Ensure this field has no more than 50 characters. You can change it in Settings.",
      ),
    ).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText('onboarding-page')).toBeInTheDocument())
  })
})

test('a rate-limit 429 on verify asks the user to wait, without locking the code', async () => {
  const user = userEvent.setup()
  mockVerify.mockRejectedValue({
    response: { status: 429, data: { detail: 'Request was throttled. Expected available in 120 seconds.' } },
  })
  renderAt('/verify-email?email=a%40b.com')
  await enterCode(user, '000000')
  expect(await screen.findByText('Too many attempts. Wait a few minutes and try again.')).toBeInTheDocument()
  expect(screen.queryByText(/throttled|seconds/i)).not.toBeInTheDocument()
  for (const box of screen.getAllByRole('textbox') as HTMLInputElement[]) {
    expect(box).not.toBeDisabled()
  }
})
