import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Link, useLocation } from 'react-router'
import { SignUpPrompt } from './SignUpPrompt'

function Where() {
  const loc = useLocation()
  return <output data-testid="where">{`${loc.pathname}${loc.search}`}</output>
}

function renderPrompt(onClose = vi.fn(), action: 'save' | 'react' = 'save') {
  render(
    <MemoryRouter initialEntries={['/jokes/7?source=share']}>
      <Routes>
        <Route path="/jokes/:id" element={<SignUpPrompt action={action} onClose={onClose} />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  )
  return onClose
}

describe('SignUpPrompt', () => {
  it('is a labelled dialog that links to sign-up and sign-in with a way back here', () => {
    renderPrompt()
    expect(screen.getByRole('dialog', { name: 'Sign up to save jokes' })).toBeInTheDocument()
    const back = encodeURIComponent('/jokes/7?source=share')
    expect(screen.getByRole('link', { name: 'Create free account' })).toHaveAttribute('href', `/register?returnTo=${back}`)
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', `/login?returnTo=${back}`)
  })

  it('uses reaction copy for a reaction', () => {
    renderPrompt(vi.fn(), 'react')
    expect(screen.getByRole('dialog', { name: 'Sign up to react' })).toBeInTheDocument()
  })

  it('closes from "Not now" and from Escape', () => {
    const onClose = renderPrompt()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('"Sign in" opens the login page', () => {
    renderPrompt()
    fireEvent.click(screen.getByRole('link', { name: 'Sign in' }))
    expect(screen.getByTestId('where').textContent).toBe(`/login?returnTo=${encodeURIComponent('/jokes/7?source=share')}`)
  })

  it('clicks inside the dialog never reach an enclosing card link', () => {
    render(
      <MemoryRouter initialEntries={['/explore']}>
        <Routes>
          <Route
            path="/explore"
            element={
              <Link to="/jokes/42">
                <SignUpPrompt action="save" onClose={vi.fn()} />
              </Link>
            }
          />
          <Route path="*" element={null} />
        </Routes>
        <Where />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('dialog'))
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.getByTestId('where').textContent).toBe('/explore')
  })
})
