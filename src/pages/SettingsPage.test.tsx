/**
 * SettingsPage tests — GDPR / account control wiring.
 *
 *  1. Change password: submitting the modal form sends old_password +
 *     new_password1 + new_password2 (OLD_PASSWORD_FIELD_ENABLED on the backend).
 *  2. Delete account: the confirm button stays disabled until the user types
 *     DELETE, then calls the delete mutation and redirects to a logged-out page.
 *  3. Export data: clicking Export my data calls the export mutation (which
 *     performs the blob download).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

// ── Router: keep everything real except useNavigate ──────────────────────────
const mockNavigate = vi.fn()
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return { ...actual, useNavigate: () => mockNavigate }
})

// ── Passthrough / stub components ────────────────────────────────────────────
vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))
vi.mock('@/components/PublicIdentityEditor', () => ({ PublicIdentityEditor: () => <div /> }))
vi.mock('@/components/BlockedUsersList', () => ({ BlockedUsersList: () => <div /> }))

const mockToast = vi.fn()
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ toast: mockToast }) }))

import { readConsent, clearConsent } from '@/features/consent/storage'
const mockUpdatePreferences = vi.fn()

// ── Preferences hooks ────────────────────────────────────────────────────────
vi.mock('@/features/preferences', () => ({
  usePreferences: () => ({
    data: {
      theme: 'light',
      notifications: { dailyJoke: true, trendingAlerts: false, collectionUpdates: true, emailDigest: false },
      privacy: { publicProfile: true, showActivity: true, shareAnalytics: false },
    },
  }),
  useUpdatePreferences: () => ({ mutate: mockUpdatePreferences }),
}))

// ── Public identity (handle + display name) ──────────────────────────────────
const mockIdentity = vi.hoisted(() => ({
  current: { display_name: 'Ani Hovhannisyan', handle: 'ani_jokes', name: 'Ani Hovhannisyan', username: '@ani_jokes' } as {
    display_name: string
    handle: string | null
    name: string
    username: string
  } | undefined,
}))
vi.mock('@/features/profile', () => ({
  usePublicIdentity: () => ({ data: mockIdentity.current, isLoading: false }),
}))

// ── Auth hooks ───────────────────────────────────────────────────────────────
const mockPasswordChangeMutate = vi.fn()
const mockDeleteMutate = vi.fn((_payload: unknown, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.())
const mockExportMutate = vi.fn()
const mockLogoutMutate = vi.fn()

vi.mock('@/features/auth', () => ({
  // username mirrors real accounts, where the auth username is the sign-in email.
  useAuth: () => ({ user: { pk: 1, email: 'a@b.com', username: 'a@b.com', first_name: 'A', last_name: 'B' } }),
  useLogout: () => ({ mutate: mockLogoutMutate, isPending: false }),
  usePasswordChange: () => ({ mutate: mockPasswordChangeMutate, isPending: false }),
  useDeleteAccount: () => ({ mutate: mockDeleteMutate, isPending: false }),
  useDataExport: () => ({ mutate: mockExportMutate, isPending: false }),
}))

import { SettingsPage } from './SettingsPage'

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter>
        <SettingsPage />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

const DEFAULT_IDENTITY = { display_name: 'Ani Hovhannisyan', handle: 'ani_jokes', name: 'Ani Hovhannisyan', username: '@ani_jokes' }

beforeEach(() => {
  vi.clearAllMocks()
  clearConsent()
  mockIdentity.current = { ...DEFAULT_IDENTITY }
})

describe('SettingsPage — change password', () => {
  it('sends old_password + new_password1 + new_password2', async () => {
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /change password/i }))
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'oldpass123' } })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'newpass456' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'newpass456' } })

    // Modal content is portaled to document.body, so query the document.
    fireEvent.submit(document.getElementById('change-password-form') as HTMLFormElement)

    expect(mockPasswordChangeMutate).toHaveBeenCalledTimes(1)
    expect(mockPasswordChangeMutate.mock.calls[0][0]).toEqual({
      old_password: 'oldpass123',
      new_password1: 'newpass456',
      new_password2: 'newpass456',
    })
  })

  it('blocks submit when the new passwords differ (no request sent)', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /change password/i }))
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'oldpass123' } })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'newpass456' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'different99' } })
    fireEvent.submit(document.getElementById('change-password-form') as HTMLFormElement)

    expect(mockPasswordChangeMutate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/do not match/i)
  })
})

describe('SettingsPage — delete account', () => {
  it('requires typing DELETE, then calls the endpoint and redirects logged-out', async () => {
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /delete my account/i }))

    // Confirm button is disabled until the user types DELETE.
    const confirmBtn = screen.getByRole('button', { name: /delete forever/i })
    expect(confirmBtn).toBeDisabled()

    fireEvent.change(screen.getByLabelText(/type delete to confirm/i), { target: { value: 'DELETE' } })
    expect(confirmBtn).toBeEnabled()

    fireEvent.click(confirmBtn)

    expect(mockDeleteMutate).toHaveBeenCalledTimes(1)
    expect(mockDeleteMutate.mock.calls[0][0]).toMatchObject({ confirm: 'DELETE' })
    // On success the hook clears auth; the page redirects to a logged-out page.
    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/login', { replace: true }))
  })

  it('includes the current password in the payload when provided', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /delete my account/i }))
    fireEvent.change(screen.getByLabelText(/type delete to confirm/i), { target: { value: 'DELETE' } })
    fireEvent.change(screen.getByLabelText(/current password for account deletion/i), { target: { value: 'mypw' } })
    fireEvent.click(screen.getByRole('button', { name: /delete forever/i }))

    expect(mockDeleteMutate.mock.calls[0][0]).toEqual({ confirm: 'DELETE', password: 'mypw' })
  })
})

describe('SettingsPage — export data', () => {
  it('triggers the export/download mutation', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /export my data/i }))
    expect(mockExportMutate).toHaveBeenCalledTimes(1)
  })
})

describe('SettingsPage audience analytics controls', () => {
  it('persists account opt-in separately from browser consent', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: 'Audience analytics' }))
    expect(mockUpdatePreferences.mock.calls[0][0].privacy.shareAnalytics).toBe(true)
    expect(readConsent()).toBeNull()
  })
  it('lets the user grant and withdraw browser consent without changing the account preference', () => {
    renderPage()
    const button = screen.getByRole('button', { name: 'Analytics in this browser' })
    fireEvent.click(button)
    expect(readConsent()?.analytics).toBe(true)
    fireEvent.click(button)
    expect(readConsent()?.analytics).toBe(false)
    expect(mockUpdatePreferences).not.toHaveBeenCalled()
  })
})

describe('SettingsPage — no dead theme picker (VIS-010, QA-017)', () => {
  it('does not render an Appearance section or a Dark option', () => {
    renderPage()
    expect(screen.queryByRole('heading', { name: /appearance/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^dark$/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /^system$/i })).toBeNull()
  })
})

describe('SettingsPage — honest sign out (COPY-013)', () => {
  it('never promises to sign out everywhere', () => {
    renderPage()
    expect(screen.queryByText(/everywhere/i)).toBeNull()
  })

  it('labels the row "Sign out" with a this-browser description, outside the danger zone', () => {
    renderPage()
    const row = screen.getByTestId('sign-out-row')
    expect(within(row).getByText('Signs you out on this browser.')).toBeInTheDocument()
    const danger = screen.getByRole('heading', { name: /danger zone/i }).closest('section') as HTMLElement
    expect(danger.contains(row)).toBe(false)
    expect(within(danger).queryByRole('button', { name: /sign out/i })).toBeNull()
  })

  it('signs out this session and lands on the home page', () => {
    renderPage()
    fireEvent.click(within(screen.getByTestId('sign-out-row')).getByRole('button', { name: /sign out/i }))
    expect(mockLogoutMutate).toHaveBeenCalledTimes(1)
    expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true })
  })
})

describe('SettingsPage — account identity rows (COPY-002, VIS-001)', () => {
  function fieldValue(label: string) {
    const eyebrow = screen.getByText(label, { selector: '.eyebrow-mono' })
    return eyebrow.nextElementSibling?.textContent
  }

  it('shows the @handle as the username, never the sign-in email', () => {
    renderPage()
    expect(fieldValue('Username')).toBe('@ani_jokes')
    expect(fieldValue('Username')).not.toContain('a@b.com')
    expect(fieldValue('Email')).toBe('a@b.com')
    expect(fieldValue('Display name')).toBe('Ani Hovhannisyan')
  })

  it('shows a dash (not the email) when no handle is set yet', () => {
    mockIdentity.current = { display_name: '', handle: null, name: 'user_1', username: '' }
    renderPage()
    expect(fieldValue('Username')).toBe('—')
    expect(screen.getAllByText('a@b.com')).toHaveLength(1) // only the Email row
    // Falls back to the auth first/last name, never to the email.
    expect(fieldValue('Display name')).toBe('A B')
  })
})

describe('SettingsPage — visible focus in the modals (A11Y-004)', () => {
  it('does not suppress the focus outline on the delete-confirm input', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /delete my account/i }))
    const input = screen.getByLabelText(/type delete to confirm/i)
    expect(input.style.outline).not.toBe('none')
    expect(input.style.outlineStyle).not.toBe('none')
    expect(screen.getByLabelText(/current password for account deletion/i).style.outline).not.toBe('none')
  })
})

describe('SettingsPage — readable descriptions (VIS-009)', () => {
  it('renders row, toggle and section descriptions at 14px or larger', () => {
    renderPage()
    const descriptions = [
      screen.getByText('Signs you out on this browser.'),
      screen.getByText('A ZIP of your account, saves, collections, and activity as JSON.'),
      screen.getByText('Let anyone view your profile and saves.'),
      screen.getByText('Irreversible actions.'),
      screen.getByText(/Permanently removes your account/),
    ]
    for (const el of descriptions) {
      expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(14)
    }
  })
})

describe('SettingsPage — no push promises (UXR-015, COPY-008)', () => {
  it('does not promise a daily push notification', () => {
    renderPage()
    expect(screen.queryByText(/push/i)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Daily joke' })).toBeNull()
    expect(screen.queryByText(/ritual time/i)).toBeNull()
  })
})

describe('SettingsPage — sentence case (VIS-017)', () => {
  it('titles the billing section "Billing & plans"', () => {
    renderPage()
    expect(screen.getByText('Billing & plans')).toBeInTheDocument()
    expect(screen.queryByText('Billing & Plans')).toBeNull()
  })
})

describe('SettingsPage — headings and title (A11Y-014)', () => {
  it('has exactly one h1, section headings are h2, and the tab title names the page', async () => {
    renderPage()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('Make it yours.')
    expect(screen.getByRole('heading', { level: 2, name: 'Account' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /danger zone/i })).toBeInTheDocument()
    expect(screen.queryAllByRole('heading', { level: 3 })).toHaveLength(0)
    await waitFor(() => expect(document.title).toBe('Settings · JokesFor'))
  })
})
