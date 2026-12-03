import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router'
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

function setup() {
  const qc = new QueryClient()
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/register']}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<div>verify-page</div>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
}

const BLOCK_MSG = 'You must be at least 13 years old to use Jokes For.'

async function fillForm(user: ReturnType<typeof userEvent.setup>, dobValue?: string) {
  await user.type(screen.getByPlaceholderText('Alex'), 'Test')
  await user.type(screen.getByPlaceholderText('you@studio.com'), 'a@b.com')
  await user.type(screen.getByPlaceholderText('At least 8 characters'), 'password123')
  if (dobValue !== undefined) {
    const dobInput = screen.getByLabelText(/date of birth/i)
    await user.clear(dobInput)
    await user.type(dobInput, dobValue)
  }
}

// Registration is one screen (decision D-07): the submit button sends the
// request directly, so the DOB gate is checked before any request is made.
function clickCreate(user: ReturnType<typeof userEvent.setup>) {
  return user.click(screen.getByRole('button', { name: /^create account/i }))
}

beforeEach(() => {
  mockRegister.mockReset()
})

test('DOB field is present and required: no request is sent without it', async () => {
  const user = userEvent.setup()
  setup()
  const dobInput = screen.getByLabelText(/date of birth/i)
  expect(dobInput).toBeInTheDocument()
  // Starts empty and neutral: no pre-filled date.
  expect(dobInput).toHaveValue('')
  await fillForm(user) // no dob
  await clickCreate(user)
  expect(dobInput).toHaveAttribute('aria-invalid', 'true')
  expect(mockRegister).not.toHaveBeenCalled()
  expect(screen.queryByText('verify-page')).not.toBeInTheDocument()
})

test('an under-13 DOB surfaces the block message and does not navigate', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onError: (e: unknown) => void }) =>
    opts.onError({ response: { status: 400, data: { date_of_birth: [BLOCK_MSG] } } }),
  )
  setup()
  await fillForm(user, '2020-01-01') // clearly under 13
  await clickCreate(user)
  expect(await screen.findByText(BLOCK_MSG)).toBeInTheDocument()
  expect(screen.queryByText('verify-page')).not.toBeInTheDocument()
})

test('a 13+ DOB includes date_of_birth and proceeds to verify-email', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((vars: { date_of_birth?: string }, opts: { onSuccess: (d: unknown) => void }) => {
    expect(vars.date_of_birth).toBe('2000-01-01')
    opts.onSuccess({ detail: 'Verification code sent to your email.', email: 'a@b.com' })
  })
  setup()
  await fillForm(user, '2000-01-01')
  await clickCreate(user)
  await waitFor(() => expect(screen.getByText('verify-page')).toBeInTheDocument())
  expect(mockRegister).toHaveBeenCalledWith(
    expect.objectContaining({ date_of_birth: '2000-01-01' }),
    expect.any(Object),
  )
})
