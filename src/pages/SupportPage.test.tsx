import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))

import { SupportPage } from './SupportPage'
import { SUPPORT_EMAIL } from '@/content/legal/contact'

function renderPage() {
  return render(
    <HelmetProvider>
      <MemoryRouter initialEntries={['/support']}>
        <SupportPage />
      </MemoryRouter>
    </HelmetProvider>,
  )
}

describe('SupportPage (D-19: one contact, /support)', () => {
  it('the single contact is support@jokesfor.net', () => {
    expect(SUPPORT_EMAIL).toBe('support@jokesfor.net')
  })

  it('has one h1 "Help and support"', () => {
    renderPage()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toBe('Help and support')
  })

  it('offers a mailto link to the support address', () => {
    renderPage()
    const mail = screen.getByRole('link', { name: 'support@jokesfor.net' })
    expect(mail.getAttribute('href')).toBe('mailto:support@jokesfor.net')
  })

  it('links to notifications (appeals), settings and every policy page', () => {
    renderPage()
    const href = (name: string | RegExp) => screen.getByRole('link', { name }).getAttribute('href')
    expect(href(/open your notifications/i)).toBe('/notifications')
    expect(href(/open settings/i)).toBe('/settings')
    expect(href(/privacy policy/i)).toBe('/privacy')
    expect(href(/terms of service/i)).toBe('/terms')
    expect(href(/cookie policy/i)).toBe('/cookie-policy')
    expect(href(/children's privacy/i)).toBe('/childrens-privacy')
  })

  it('explains the 14-day appeal window and both delete-account paths', () => {
    renderPage()
    expect(screen.getByText(/appeal within 14 days/i)).toBeInTheDocument()
    expect(screen.getByText(/On the web: Settings → Delete account/)).toBeInTheDocument()
    expect(screen.getByText(/On iPhone: You → Support & legal → Delete account/)).toBeInTheDocument()
  })

  it('every link is at least 44 px tall (touch target)', () => {
    renderPage()
    for (const link of screen.getAllByRole('link')) {
      expect(link.style.minHeight).toBe('44px')
    }
  })
})
