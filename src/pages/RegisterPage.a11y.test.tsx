import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@/components/ui/toast-provider'
import { vi, beforeEach, test, expect } from 'vitest'

const mockRegister = vi.fn()
vi.mock('@/features/auth', async (orig) => ({
  ...(await orig<typeof import('@/features/auth')>()),
  useRegister: () => ({ mutate: mockRegister, isPending: false }),
}))

import { RegisterPage } from './RegisterPage'

beforeEach(() => {
  mockRegister.mockReset()
})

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

type User = ReturnType<typeof userEvent.setup>

async function fillValidForm(user: User, overrides: { email?: string; dob?: string } = {}) {
  await user.type(screen.getByLabelText('First name'), 'Alex')
  await user.type(screen.getByLabelText('Email'), overrides.email ?? 'a@b.com')
  await user.type(screen.getByLabelText('Date of birth'), overrides.dob ?? '2000-01-01')
  await user.type(screen.getByLabelText('Password'), 'password123')
}

// Registration is one screen (decision D-07): the submit button is "Create
// account" and sends the request once the fields are valid.
function submitButton() {
  return screen.getByRole('button', { name: /^create account/i })
}

function clickSubmit(user: User) {
  return user.click(submitButton())
}

function describedText(el: HTMLElement): string {
  const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
}

// A11Y-005 / SWARM-009: every registration field has a programmatic label.
test('every registration field resolves by its label', () => {
  setup()
  expect(screen.getByLabelText('First name')).toHaveAttribute('type', 'text')
  expect(screen.getByLabelText(/handle/i)).toHaveAttribute('type', 'text')
  expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'email')
  expect(screen.getByLabelText('Date of birth')).toHaveAttribute('type', 'date')
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
})

// A11Y-005: errors are linked to their field and focus moves to the first one.
test('submitting an empty form marks each required field invalid and focuses the first', async () => {
  const user = userEvent.setup()
  setup()
  await clickSubmit(user)

  const firstName = screen.getByLabelText('First name')
  expect(firstName).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(firstName)).toMatch(/enter your first name/i)
  expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByLabelText('Date of birth')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  await waitFor(() => expect(firstName).toHaveFocus())
  // Nothing is sent while fields are invalid.
  expect(mockRegister).not.toHaveBeenCalled()
})

test('typing into an invalid field clears its error', async () => {
  const user = userEvent.setup()
  setup()
  await clickSubmit(user)
  const email = screen.getByLabelText('Email')
  expect(email).toHaveAttribute('aria-invalid', 'true')
  await user.type(email, 'a')
  expect(email).not.toHaveAttribute('aria-invalid')
})

test('an invalid email is flagged on blur with a fix-it message', async () => {
  const user = userEvent.setup()
  setup()
  const email = screen.getByLabelText('Email')
  await user.type(email, 'not-an-email')
  await user.tab()
  expect(email).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(email)).toMatch(/valid email address/i)
})

// SWARM-023: a future DOB gets an inline error, not only a native bubble.
test('a future date of birth shows an inline error and blocks submit', async () => {
  const user = userEvent.setup()
  setup()
  await fillValidForm(user, { dob: '2999-01-01' })
  await clickSubmit(user)
  const dob = screen.getByLabelText('Date of birth')
  expect(dob).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(dob)).toMatch(/can't be in the future/i)
  await waitFor(() => expect(dob).toHaveFocus())
  expect(mockRegister).not.toHaveBeenCalled()
})

// MOB-003: a duplicate email is shown under Email (not only in an
// off-screen alert) and focus moves to the field.
test('a duplicate-email 400 renders under Email with aria-invalid and moves focus there', async () => {
  const user = userEvent.setup()
  const DUP = 'A user is already registered with this e-mail address.'
  mockRegister.mockImplementation((_vars: unknown, opts: { onError: (e: unknown) => void }) =>
    opts.onError({ response: { status: 400, data: { email: [DUP] } } }),
  )
  setup()
  await fillValidForm(user)
  await clickSubmit(user)

  const email = await screen.findByLabelText('Email')
  expect(email).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(email)).toBe(DUP)
  await waitFor(() => expect(email).toHaveFocus())
  // The user's input is kept.
  expect(email).toHaveValue('a@b.com')
  expect(screen.queryByText('verify-page')).not.toBeInTheDocument()
})

test('a server password error moves focus to Password, not First name', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onError: (e: unknown) => void }) =>
    opts.onError({ response: { status: 400, data: { password1: ['This password is too common.'] } } }),
  )
  setup()
  await fillValidForm(user)
  await clickSubmit(user)

  const password = await screen.findByLabelText('Password')
  await waitFor(() => expect(password).toHaveFocus())
  expect(describedText(password)).toMatch(/too common/i)
  expect(screen.getByLabelText('First name')).not.toHaveFocus()
})

test('a non-field server error is shown in a focused alert', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onError: (e: unknown) => void }) =>
    opts.onError({ response: { status: 500, data: {} } }),
  )
  setup()
  await fillValidForm(user)
  await clickSubmit(user)

  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent(/unable to create account/i)
  await waitFor(() => expect(alert).toHaveFocus())
})

// A11Y-014: the page has one h1. (A11Y-013's focus-on-step-change no longer
// applies: registration is one screen since decision D-07.)
test('the page heading is a single h1 with no step counter', () => {
  setup()
  const h1s = screen.getAllByRole('heading', { level: 1 })
  expect(h1s).toHaveLength(1)
  expect(h1s[0]).toHaveTextContent(/build a funny account/i)
  expect(screen.queryByText(/step \d of/i)).not.toBeInTheDocument()
})

// ONB-2 / D-07: one screen. No pronoun or venue questions, no 9:00 promise,
// no "Step 1 of 2"; the name is capped at 50 characters.
test('registration is one screen with no pronoun, venue or step-2 content', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onSuccess: (d: unknown) => void }) =>
    opts.onSuccess({ detail: 'Verification code sent to your email.', email: 'a@b.com' }),
  )
  const { container } = setup()
  expect(container.textContent).not.toMatch(/step 1 of|step 2|pronoun|they\/them|where will you tell|on stage|9:00/i)
  expect(screen.queryByRole('group')).not.toBeInTheDocument()
  expect(screen.getByLabelText('First name')).toHaveAttribute('maxLength', '50')

  await fillValidForm(user)
  await clickSubmit(user)
  // One submit goes straight to verification: no intermediate step.
  expect(await screen.findByText('verify-page')).toBeInTheDocument()
  expect(mockRegister).toHaveBeenCalledTimes(1)
})

test('a name over 50 characters gets an inline error and is not sent', async () => {
  const user = userEvent.setup()
  setup()
  await fillValidForm(user)
  const name = screen.getByLabelText('First name')
  // maxLength stops typing past 50; a programmatic or pasted overflow is still
  // caught by validation.
  fireEvent.change(name, { target: { value: 'A'.repeat(51) } })
  await clickSubmit(user)
  expect(name).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(name)).toBe('Use 50 characters or fewer.')
  expect(mockRegister).not.toHaveBeenCalled()
})

// MOB-005: the show-password toggle is a 44x44 target and the input leaves
// room for it.
test('the show-password toggle is 44x44 and toggles the field type', async () => {
  const user = userEvent.setup()
  setup()
  const toggle = screen.getByRole('button', { name: 'Show password' })
  expect(toggle.style.width).toBe('44px')
  expect(toggle.style.height).toBe('44px')
  const password = screen.getByLabelText('Password')
  expect(password.style.paddingRight).toBe('48px')
  await user.click(toggle)
  expect(password).toHaveAttribute('type', 'text')
  expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument()
})

// COPY-005: no "Weak." verdict on an empty password.
test('the strength label is hidden while the password is empty', async () => {
  const user = userEvent.setup()
  setup()
  expect(screen.queryByText('Weak.')).not.toBeInTheDocument()
  await user.type(screen.getByLabelText('Password'), 'abc')
  expect(screen.getByText('Weak.')).toBeInTheDocument()
  await user.clear(screen.getByLabelText('Password'))
  expect(screen.queryByText('Weak.')).not.toBeInTheDocument()
})

// QA-004: the handle is checked against the server rule before submit, so an
// Armenian or punctuated handle can no longer be rejected after sign-up
// (which used to drop the display name with it).
test('an invalid handle blocks submit with an inline error', async () => {
  const user = userEvent.setup()
  setup()
  await fillValidForm(user)
  const handle = screen.getByLabelText(/handle/i)
  await user.type(handle, '@Հայկ-test!')
  await clickSubmit(user)
  expect(handle).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(handle)).toBe('Use 3–30 letters a–z, numbers or _.')
  await waitFor(() => expect(handle).toHaveFocus())
  expect(mockRegister).not.toHaveBeenCalled()
})

// QA-018: a reserved handle ('admin', a jokes_for brand variant) passed sign-up
// and was refused only after the email code, leaving the account @user<id>.
test.each(['admin', '@Support', 'jokes_for_team'])('the reserved handle %s blocks submit with an inline error', async (value) => {
  const user = userEvent.setup()
  setup()
  await fillValidForm(user)
  const handle = screen.getByLabelText(/handle/i)
  await user.type(handle, value)
  await clickSubmit(user)
  expect(handle).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(handle)).toBe('That handle is reserved. Please pick another one.')
  expect(mockRegister).not.toHaveBeenCalled()
})

test('a look-alike that is not reserved (admin1) is accepted', async () => {
  const user = userEvent.setup()
  setup()
  const handle = screen.getByLabelText(/handle/i)
  await user.type(handle, 'admin1')
  await user.tab()
  expect(handle).not.toHaveAttribute('aria-invalid', 'true')
})

test('a too-short handle is flagged on blur', async () => {
  const user = userEvent.setup()
  setup()
  const handle = screen.getByLabelText(/handle/i)
  await user.type(handle, 'ab')
  await user.tab()
  expect(handle).toHaveAttribute('aria-invalid', 'true')
})

function VerifyStateProbe() {
  const state = useLocation().state as { firstName?: string; handle?: string } | null
  return <div>verify-page {state?.firstName}|{state?.handle}</div>
}

test('a valid handle is normalised (@ stripped, lower-cased) and carried to verification', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onSuccess: (d: unknown) => void }) =>
    opts.onSuccess({ detail: 'Verification code sent to your email.', email: 'a@b.com' }),
  )
  const qc = new QueryClient()
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/register']}>
          <Routes>
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyStateProbe />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  )
  await fillValidForm(user)
  await user.type(screen.getByLabelText(/handle/i), '@Alex_Q')
  await clickSubmit(user)
  expect(await screen.findByText('verify-page Alex|alex_q')).toBeInTheDocument()
})

// UXR-015 / SWARM-030 / COPY-010 / COPY-008: no dead push checkbox and no
// push or delivery-time promise (the web app sends no push).
test('the form promises no push, notification or delivery time', () => {
  const { container } = setup()
  const forbidden = /9:00|push|notification|two quick questions|we do sell jokes/i
  expect(container.textContent).not.toMatch(forbidden)
  expect(container.textContent).not.toMatch(/personali[sz]e the daily joke/i)
  expect(screen.getByText('Create your account. It takes a minute.')).toBeInTheDocument()
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
})

// A11Y-011 / VIS-009: the consent line is >= 14px and its links are
// underlined (not distinguished by colour alone).
test('the consent line is 14px with underlined Terms and Privacy links', () => {
  setup()
  const terms = screen.getByRole('link', { name: 'Terms' })
  const privacy = screen.getByRole('link', { name: 'Privacy' })
  expect(terms.style.textDecoration).toBe('underline')
  expect(privacy.style.textDecoration).toBe('underline')
  expect((terms.parentElement as HTMLElement).style.fontSize).toBe('14px')
})

test('has its own page title, not the generic site title (A11Y-014)', async () => {
  setup()
  await waitFor(() => expect(document.title).toBe('Create your account · JokesFor'))
})

test('pressing Create account keeps focus in the field, so its blur validation cannot shift the button before the click lands', () => {
  setup()
  const firstName = screen.getByLabelText('First name')
  firstName.focus()
  const submit = submitButton()
  // Default prevented: the browser does not move focus to the button on press.
  expect(fireEvent.mouseDown(submit)).toBe(false)
  expect(firstName).toHaveFocus()
})
