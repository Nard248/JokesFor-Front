import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const mockReportMutate = vi.fn()
vi.mock('@/features/moderation', () => ({
  useReportJoke: () => ({ mutate: mockReportMutate, isPending: false, isError: false }),
}))

const mockToast = vi.fn()
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ toast: mockToast }) }))

const mockUseAuthStore = vi.fn()
vi.mock('@/features/auth/store', () => ({
  useAuthStore: (selector: (s: { isAuthenticated: boolean }) => unknown) => mockUseAuthStore(selector),
}))

const mockNavigate = vi.fn()
vi.mock('react-router', async (importOriginal) => {
  const original = await importOriginal<typeof import('react-router')>()
  return { ...original, useNavigate: () => mockNavigate }
})

import { ReportJokeButton } from './ReportJokeButton'

beforeEach(() => {
  vi.clearAllMocks()
  mockUseAuthStore.mockImplementation((sel: (s: { isAuthenticated: boolean }) => unknown) =>
    sel({ isAuthenticated: true }),
  )
})

describe('ReportJokeButton', () => {
  it('unauthenticated click navigates to /login and opens no modal', () => {
    mockUseAuthStore.mockImplementation((sel: (s: { isAuthenticated: boolean }) => unknown) =>
      sel({ isAuthenticated: false }),
    )
    render(<ReportJokeButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('report-joke-button'))
    expect(mockNavigate).toHaveBeenCalledWith('/login')
    expect(screen.queryByText('Report this joke')).toBeNull()
    expect(mockReportMutate).not.toHaveBeenCalled()
  })

  it('does not submit until a reason is chosen', () => {
    render(<ReportJokeButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('report-joke-button'))
    expect(screen.getByText('Report this joke')).toBeTruthy()
    fireEvent.click(screen.getByTestId('report-submit'))
    expect(mockReportMutate).not.toHaveBeenCalled()
  })

  it('authenticated: opens modal, picks a reason, submits the report', () => {
    render(<ReportJokeButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('report-joke-button'))
    fireEvent.click(screen.getByText('Spam'))
    fireEvent.click(screen.getByTestId('report-submit'))
    expect(mockReportMutate).toHaveBeenCalledTimes(1)
    expect(mockReportMutate.mock.calls[0][0]).toMatchObject({ joke: 5, reason: 'spam' })
  })

  // A11Y-005: the optional details field had only a placeholder.
  it('the details textarea has a programmatic label', () => {
    render(<ReportJokeButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('report-joke-button'))
    const field = screen.getByLabelText("What's wrong? (optional)")
    expect(field.tagName).toBe('TEXTAREA')
  })

  // SWARM-033: closing the dialog was the only feedback.
  it('shows a success toast once the report is received', () => {
    mockReportMutate.mockImplementation((_data, opts) => opts?.onSuccess?.())
    render(<ReportJokeButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('report-joke-button'))
    fireEvent.click(screen.getByText('Spam'))
    fireEvent.click(screen.getByTestId('report-submit'))
    expect(mockToast).toHaveBeenCalledTimes(1)
    expect(mockToast.mock.calls[0][0]).toMatchObject({
      message: 'Report received — our moderators will review it.',
      variant: 'success',
    })
    expect(screen.queryByText('Report this joke')).toBeNull()
  })

  // VIS-019 / MOB-006: a bare 32px flag icon next to 48px labelled pills.
  it('the trigger is a labelled 44px pill', () => {
    render(<ReportJokeButton jokeId={5} />)
    const trigger = screen.getByRole('button', { name: 'Report joke' })
    expect(trigger.textContent).toBe('Report')
    expect(trigger.style.height).toBe('44px')
  })

  it('after reporting it reads "Reported" and does not reopen the dialog', () => {
    mockReportMutate.mockImplementation((_data, opts) => opts?.onSuccess?.())
    render(<ReportJokeButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('report-joke-button'))
    fireEvent.click(screen.getByText('Spam'))
    fireEvent.click(screen.getByTestId('report-submit'))
    const trigger = screen.getByRole('button', { name: 'Joke reported' })
    expect(trigger.textContent).toBe('Reported')
    expect(trigger.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(trigger)
    expect(screen.queryByText('Report this joke')).toBeNull()
  })
})
