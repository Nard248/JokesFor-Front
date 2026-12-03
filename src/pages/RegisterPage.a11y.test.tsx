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

async function fillValidStep1(user: User, overrides: { email?: string; dob?: string } = {}) {
  await user.type(screen.getByLabelText('First name'), 'Alex')
  await user.type(screen.getByLabelText('Email'), overrides.email ?? 'a@b.com')
  await user.type(screen.getByLabelText('Date of birth'), overrides.dob ?? '2000-01-01')
  await user.type(screen.getByLabelText('Password'), 'password123')
}

function clickContinue(user: User) {
  const submit = screen
    .getAllByRole('button', { name: /continue/i })
    .find((b) => (b as HTMLButtonElement).type === 'submit')
  return user.click(submit!)
}

function describedText(el: HTMLElement): string {
  const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
}

// A11Y-005 / SWARM-009: every step-1 field has a programmatic label.
test('every step-1 field resolves by its label', () => {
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
  await clickContinue(user)

  const firstName = screen.getByLabelText('First name')
  expect(firstName).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(firstName)).toMatch(/enter your first name/i)
  expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByLabelText('Date of birth')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true')
  await waitFor(() => expect(firstName).toHaveFocus())
  // Still on step 1.
  expect(screen.queryByRole('button', { name: /create account/i })).not.toBeInTheDocument()
})

test('typing into an invalid field clears its error', async () => {
  const user = userEvent.setup()
  setup()
  await clickContinue(user)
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
test('a future date of birth shows an inline error and blocks Continue', async () => {
  const user = userEvent.setup()
  setup()
  await fillValidStep1(user, { dob: '2999-01-01' })
  await clickContinue(user)
  const dob = screen.getByLabelText('Date of birth')
  expect(dob).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(dob)).toMatch(/can't be in the future/i)
  await waitFor(() => expect(dob).toHaveFocus())
  expect(screen.queryByRole('button', { name: /create account/i })).not.toBeInTheDocument()
})

// MOB-003: a duplicate email returns the user to step 1 with the error under
// Email (not only in an off-screen alert) and focus on the field.
test('a duplicate-email 400 renders under Email with aria-invalid and moves focus there', async () => {
  const user = userEvent.setup()
  const DUP = 'A user is already registered with this e-mail address.'
  mockRegister.mockImplementation((_vars: unknown, opts: { onError: (e: unknown) => void }) =>
    opts.onError({ response: { status: 400, data: { email: [DUP] } } }),
  )
  setup()
  await fillValidStep1(user)
  await clickContinue(user)
  await user.click(screen.getByRole('button', { name: /create account/i }))

  const email = await screen.findByLabelText('Email')
  expect(email).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(email)).toBe(DUP)
  await waitFor(() => expect(email).toHaveFocus())
  // The user's input is kept.
  expect(email).toHaveValue('a@b.com')
  expect(screen.queryByText('verify-page')).not.toBeInTheDocument()
})

test('returning to step 1 after a server error does not autofocus First name', async () => {
  const user = userEvent.setup()
  mockRegister.mockImplementation((_vars: unknown, opts: { onError: (e: unknown) => void }) =>
    opts.onError({ response: { status: 400, data: { password1: ['This password is too common.'] } } }),
  )
  setup()
  await fillValidStep1(user)
  await clickContinue(user)
  await user.click(screen.getByRole('button', { name: /create account/i }))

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
  await fillValidStep1(user)
  await clickContinue(user)
  await user.click(screen.getByRole('button', { name: /create account/i }))

  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent(/unable to create account/i)
  await waitFor(() => expect(alert).toHaveFocus())
})

// A11Y-014: the page has one h1. A11Y-013: focus follows step changes.
test('the page heading is an h1 and receives focus on each step change', async () => {
  const user = userEvent.setup()
  setup()
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)

  await fillValidStep1(user)
  await clickContinue(user)
  const step2Heading = screen.getByRole('heading', { level: 1 })
  expect(step2Heading).toHaveTextContent(/a few things/i)
  await waitFor(() => expect(step2Heading).toHaveFocus())

  await user.click(screen.getByRole('button', { name: /back/i }))
  const step1Heading = screen.getByRole('heading', { level: 1 })
  await waitFor(() => expect(step1Heading).toHaveFocus())
  // Values typed on step 1 survive the round trip.
  expect(screen.getByLabelText('Email')).toHaveValue('a@b.com')
})

test('each step-2 question is a named group', async () => {
  const user = userEvent.setup()
  setup()
  await fillValidStep1(user)
  await clickContinue(user)
  const pronouns = screen.getByRole('group', { name: /what do we call you/i })
  expect(pronouns).toContainElement(screen.getByRole('button', { name: 'they/them' }))
  expect(screen.getByRole('group', { name: /where will you tell/i })).toBeInTheDocument()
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

// QA-004: the handle is checked against the server rule on step 1, so an
// Armenian or punctuated handle can no longer be rejected after sign-up
// (which used to drop the display name with it).
test('an invalid handle blocks Continue with an inline error', async () => {
  const user = userEvent.setup()
  setup()
  await fillValidStep1(user)
  const handle = screen.getByLabelText(/handle/i)
  await user.type(handle, '@Հայկ-test!')
  await clickContinue(user)
  expect(handle).toHaveAttribute('aria-invalid', 'true')
  expect(describedText(handle)).toBe('Use 3–30 letters a–z, numbers or _.')
  await waitFor(() => expect(handle).toHaveFocus())
  expect(screen.queryByRole('button', { name: /create account/i })).not.toBeInTheDocument()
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
  await fillValidStep1(user)
  await user.type(screen.getByLabelText(/handle/i), '@Alex_Q')
  await clickContinue(user)
  await user.click(screen.getByRole('button', { name: /create account/i }))
  expect(await screen.findByText('verify-page Alex|alex_q')).toBeInTheDocument()
})

// UXR-015 / SWARM-030 / COPY-010 / COPY-008: no dead push checkbox and no
// push or delivery-time promise on either step (the web app sends no push).
test('no step promises a push, a notification or a delivery time', async () => {
  const user = userEvent.setup()
  const { container } = setup()
  const forbidden = /9:00|push|notification|two quick questions|we do sell jokes/i
  expect(container.textContent).not.toMatch(forbidden)
  expect(screen.getByText('Create your account — it takes a minute.')).toBeInTheDocument()

  await fillValidStep1(user)
  await clickContinue(user)
  expect(screen.getByRole('button', { name: /create account/i })).toBeInTheDocument()
  expect(container.textContent).not.toMatch(forbidden)
  expect(container.textContent).not.toMatch(/personali[sz]e the daily joke/i)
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

test('pressing Continue keeps focus in the field, so its blur validation cannot shift the button before the click lands', () => {
  setup()
  const firstName = screen.getByLabelText('First name')
  firstName.focus()
  const submit = screen
    .getAllByRole('button', { name: /continue/i })
    .find((b) => (b as HTMLButtonElement).type === 'submit')!
  // Default prevented: the browser does not move focus to the button on press.
  expect(fireEvent.mouseDown(submit)).toBe(false)
  expect(firstName).toHaveFocus()
})
