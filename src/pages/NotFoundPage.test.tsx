import { describe, it, expect } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { NotFoundPage } from './NotFoundPage'

function renderNotFound() {
  return render(
    <MemoryRouter initialEntries={['/nope']}>
      <NotFoundPage />
    </MemoryRouter>,
  )
}

describe('NotFoundPage', () => {
  it('names the page in the browser tab, with the JokesFor brand (A11Y-014)', async () => {
    renderNotFound()
    await waitFor(() => expect(document.title).toBe('Page not found · JokesFor'))
  })

  it('says plainly that the page does not exist (VIS-017)', () => {
    renderNotFound()
    expect(screen.getByRole('heading', { level: 2, name: "This page doesn't exist" })).toBeInTheDocument()
    expect(screen.queryByText(/this joke doesn't exist/i)).toBeNull()
  })

  it('uses sentence-case actions that lead home and to search', () => {
    renderNotFound()
    expect(screen.getByRole('link', { name: 'Take me home' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Try searching' })).toHaveAttribute('href', '/search')
  })

  it('wraps the action buttons so they reflow at 320 px (MOB-015)', () => {
    renderNotFound()
    const row = screen.getByRole('link', { name: 'Take me home' }).parentElement
    expect(row).toHaveClass('flex-wrap')
  })

  it('spells the brand "JokesFor" in the logo alt text', () => {
    renderNotFound()
    expect(screen.getByRole('img', { name: 'JokesFor' })).toBeInTheDocument()
  })
})
