import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@/components/ui/toast-provider'
import { vi, beforeEach } from 'vitest'

const mockRegister = vi.fn()
vi.mock('@/features/auth', async (orig) => ({
  ...(await orig<typeof import('@/features/auth')>()),
  useRegister: () => ({ mutate: mockRegister, isPending: false }),
  useUpdateUser: () => ({ mutate: vi.fn(), isPending: false }),
}))

import { RegisterPage } from './RegisterPage'

// Renders the URL the register page navigated to, so tests can assert the
// query string (email + returnTo) that /verify-email receives.
function VerifyProbe() {
  const location = useLocation()
  return <div data-testid="verify-page">{`${location.pathname}${location.search}`}</div>
}

function setup(url = '/register') {
  const qc = new QueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={[url]}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyProbe />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

type User = ReturnType<typeof userEvent.setup>

async function fillForm(user: User) {
  await user.type(screen.getByPlaceholderText('Alex'), 'Test')
  await user.type(screen.getByPlaceholderText('you@studio.com'), 'a@b.com')
  await user.type(screen.getByPlaceholderText('At least 8 characters'), 'password123')
  await user.type(screen.getByLabelText(/date of birth/i), '2000-01-01')
}

function clickCreate(user: User) {
  return user.click(screen.getByRole('button', { name: /^create account/i }))
}

beforeEach(() => {
  mockRegister.mockReset()
  sessionStorage.clear()
})

/**
 * Approach: mock useRegister so that mutate(vars, opts) immediately calls
 * opts.onSuccess with a gated-mode payload (no 'access' key). Registration is
 * one screen (decision D-07): a single submit sends the request.
 */
test('one submit sends only the registration payload and routes to /verify-email', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onSuccess: (d: unknown) => void }) =>
    opts.onSuccess({ detail: 'Verification code sent to your email.', email: 'a@b.com' }),
  )
  setup()

  await fillForm(user)
  await clickCreate(user)

  await waitFor(() => expect(screen.getByTestId('verify-page')).toBeInTheDocument())
  expect(screen.getByTestId('verify-page').textContent).toBe('/verify-email?email=a%40b.com')
  expect(mockRegister).toHaveBeenCalledTimes(1)
  // No pronoun, venue or notification fields: the payload is exactly what
  // /auth/registration/ accepts.
  expect(mockRegister.mock.calls[0][0]).toEqual({
    email: 'a@b.com',
    password1: 'password123',
    password2: 'password123',
    date_of_birth: '2000-01-01',
  })
})

test('a safe returnTo is carried to /verify-email (ONB-1)', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onSuccess: (d: unknown) => void }) =>
    opts.onSuccess({ detail: 'Verification code sent to your email.', email: 'a@b.com' }),
  )
  setup('/register?returnTo=%2Fexplore')

  await fillForm(user)
  await clickCreate(user)

  await waitFor(() => expect(screen.getByTestId('verify-page')).toBeInTheDocument())
  expect(screen.getByTestId('verify-page').textContent).toBe('/verify-email?email=a%40b.com&returnTo=%2Fexplore')
})

test('an unsafe returnTo is dropped before /verify-email (ONB-1)', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onSuccess: (d: unknown) => void }) =>
    opts.onSuccess({ detail: 'Verification code sent to your email.', email: 'a@b.com' }),
  )
  setup('/register?returnTo=%2F%2Fevil.com')

  await fillForm(user)
  await clickCreate(user)

  await waitFor(() => expect(screen.getByTestId('verify-page')).toBeInTheDocument())
  expect(screen.getByTestId('verify-page').textContent).toBe('/verify-email?email=a%40b.com')
})

test('the chosen name and handle are stashed for a reload of /verify-email', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onSuccess: (d: unknown) => void }) =>
    opts.onSuccess({ detail: 'Verification code sent to your email.', email: 'a@b.com' }),
  )
  setup()

  await fillForm(user)
  await user.type(screen.getByLabelText(/handle/i), '@Test_Q')
  await clickCreate(user)

  await waitFor(() => expect(screen.getByTestId('verify-page')).toBeInTheDocument())
  expect(JSON.parse(sessionStorage.getItem('jokesfor-pending-identity') ?? 'null')).toEqual({
    email: 'a@b.com',
    firstName: 'Test',
    handle: 'test_q',
  })
})

test('registration 502 (email send failed) routes to verify with the form email', async () => {
  const user = userEvent.setup()
  // Mock registers an immediate onError with a 502 (account created, send failed)
  mockRegister.mockImplementation((_vars: unknown, opts: { onError: (e: unknown) => void }) =>
    opts.onError({ response: { status: 502, data: { detail: 'Email failed to send.', email: 'a@b.com' } } }),
  )
  setup('/register?returnTo=%2Fexplore')

  await fillForm(user)
  await clickCreate(user)

  await waitFor(() => expect(screen.getByTestId('verify-page')).toBeInTheDocument())
  expect(screen.getByTestId('verify-page').textContent).toBe(
    '/verify-email?email=a%40b.com&returnTo=%2Fexplore&sendFailed=1',
  )
})
