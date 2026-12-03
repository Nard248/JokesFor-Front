import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { AppealDTO } from '@/lib/api'

const mockMutate = vi.fn()
const mockReset = vi.fn()
let mutationState: { isPending: boolean; isError: boolean; error: unknown }
let myAppeals: AppealDTO[] | undefined

vi.mock('@/features/appeals', () => ({
  useCreateAppeal: () => ({ mutate: mockMutate, reset: mockReset, ...mutationState }),
  useMyAppeals: () => ({ data: myAppeals }),
}))

function appeal(over: Partial<AppealDTO>): AppealDTO {
  return {
    id: 1, action_type: 'rejection', status: 'pending', reason_text: 'r',
    target_type: 'submission', target_id: 42, target_preview: '',
    created_at: '2026-12-01T00:00:00Z', resolved_at: null, resolution_note: '',
    ...over,
  }
}

import { AppealButton } from './AppealButton'

beforeEach(() => {
  mockMutate.mockReset()
  mockReset.mockReset()
  mutationState = { isPending: false, isError: false, error: undefined }
  myAppeals = []
})

describe('AppealButton', () => {
  it('opens the modal on click', () => {
    render(<AppealButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('appeal-button'))
    expect(screen.getByText('Appeal this decision', { selector: 'h2' })).toBeTruthy()
  })

  it('does not submit an empty reason', () => {
    render(<AppealButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('appeal-button'))
    fireEvent.click(screen.getByTestId('appeal-submit'))
    expect(mockMutate).not.toHaveBeenCalled()
  })

  it('posts the reason for a takedown appeal and shows success/closes on 201', () => {
    mockMutate.mockImplementation((_data, opts) => opts?.onSuccess?.())
    render(<AppealButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('appeal-button'))
    fireEvent.change(screen.getByTestId('appeal-reason'), { target: { value: 'This was a mistake.' } })
    fireEvent.click(screen.getByTestId('appeal-submit'))

    expect(mockMutate).toHaveBeenCalledTimes(1)
    expect(mockMutate.mock.calls[0][0]).toEqual({
      joke_id: 5,
      submission_id: undefined,
      reason_text: 'This was a mistake.',
    })
    // Modal closed + success indicator shown
    expect(screen.queryByText('Appeal this decision', { selector: 'h2' })).toBeNull()
    expect(screen.getByTestId('appeal-submitted')).toBeTruthy()
  })

  // r1a v2: the 12px confirmation inherited a 24px line box from its inline
  // parent, so wrapped lines were double-spaced on phones.
  it('sets the confirmation type size and a 1.5 line-height on the status region itself', () => {
    mockMutate.mockImplementation((_data, opts) => opts?.onSuccess?.())
    render(<AppealButton jokeId={5} compact />)
    fireEvent.click(screen.getByTestId('appeal-button'))
    fireEvent.change(screen.getByTestId('appeal-reason'), { target: { value: 'This was a mistake.' } })
    fireEvent.click(screen.getByTestId('appeal-submit'))
    const region = screen.getByTestId('appeal-submitted').closest('[role="status"]') as HTMLElement
    expect(region.style.lineHeight).toBe('1.5')
    expect(region.style.fontSize).toBe('12px')
  })

  // A11Y-012: the confirmation must be announced (polite live region) and
  // keep keyboard focus in place instead of dropping it to <body>.
  it('announces success through role=status and moves focus to the confirmation', () => {
    mockMutate.mockImplementation((_data, opts) => opts?.onSuccess?.())
    render(<AppealButton jokeId={5} />)
    // The live region exists (empty) before submission so its later text is announced.
    expect(screen.getByRole('status').textContent).toBe('')
    fireEvent.click(screen.getByTestId('appeal-button'))
    fireEvent.change(screen.getByTestId('appeal-reason'), { target: { value: 'Please look again.' } })
    fireEvent.click(screen.getByTestId('appeal-submit'))

    const status = screen.getByRole('status')
    expect(status.textContent).toMatch(/Appeal submitted/)
    expect(status.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  })

  // UXC-011 / SWARM-019: after appealing, the notice kept offering "Appeal".
  describe('when an appeal is already pending', () => {
    it('renders a disabled "Appeal pending" for the same submission', () => {
      myAppeals = [appeal({ target_type: 'submission', target_id: 42 })]
      render(<AppealButton submissionId={42} label="Appeal" />)
      const pending = screen.getByTestId('appeal-pending')
      expect(pending.textContent).toBe('Appeal pending')
      expect((pending as HTMLButtonElement).disabled).toBe(true)
      expect(screen.queryByTestId('appeal-button')).toBeNull()
    })

    it('renders a disabled "Appeal pending" for the same removed joke', () => {
      myAppeals = [appeal({ action_type: 'takedown', target_type: 'joke', target_id: 5 })]
      render(<AppealButton jokeId={5} />)
      expect((screen.getByTestId('appeal-pending') as HTMLButtonElement).disabled).toBe(true)
    })

    it('still offers Appeal for a different target, or when the earlier appeal is resolved', () => {
      myAppeals = [
        appeal({ target_type: 'submission', target_id: 41 }),
        // a joke and a submission can share an id: target_type must match too
        appeal({ target_type: 'joke', target_id: 42 }),
        appeal({ target_type: 'submission', target_id: 42, status: 'upheld' }),
      ]
      render(<AppealButton submissionId={42} />)
      expect(screen.getByTestId('appeal-button')).toBeTruthy()
      expect(screen.queryByTestId('appeal-pending')).toBeNull()
    })
  })

  it('posts the reason for a rejection appeal with submissionId', () => {
    mockMutate.mockImplementation((_data, opts) => opts?.onSuccess?.())
    render(<AppealButton submissionId={42} />)
    fireEvent.click(screen.getByTestId('appeal-button'))
    fireEvent.change(screen.getByTestId('appeal-reason'), { target: { value: 'Please reconsider.' } })
    fireEvent.click(screen.getByTestId('appeal-submit'))

    expect(mockMutate.mock.calls[0][0]).toEqual({
      joke_id: undefined,
      submission_id: 42,
      reason_text: 'Please reconsider.',
    })
  })

  it('surfaces a 400 duplicate/window error and keeps the modal open', () => {
    mutationState = {
      isPending: false,
      isError: true,
      error: { response: { data: { non_field_errors: ['An appeal is already pending for this joke.'] } } },
    }
    render(<AppealButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('appeal-button'))
    fireEvent.change(screen.getByTestId('appeal-reason'), { target: { value: 'Again please.' } })
    fireEvent.click(screen.getByTestId('appeal-submit'))

    expect(screen.getByTestId('appeal-error').textContent).toBe(
      'An appeal is already pending for this joke.',
    )
    // Still open — mutate didn't call onSuccess since it's mocked to no-op here
    expect(screen.getByText('Appeal this decision', { selector: 'h2' })).toBeTruthy()
  })

  it('falls back to a generic message when the error has no recognizable shape', () => {
    mutationState = { isPending: false, isError: true, error: new Error('network down') }
    render(<AppealButton jokeId={5} />)
    fireEvent.click(screen.getByTestId('appeal-button'))
    fireEvent.change(screen.getByTestId('appeal-reason'), { target: { value: 'x' } })
    fireEvent.click(screen.getByTestId('appeal-submit'))

    expect(screen.getByTestId('appeal-error').textContent).toBe(
      'Could not submit your appeal. Please try again.',
    )
  })

  it('trigger and pending state are 44px touch targets, also when compact (3.2)', () => {
    const { unmount } = render(<AppealButton submissionId={42} label="Appeal" compact />)
    expect(screen.getByTestId('appeal-button').style.minHeight).toBe('44px')
    unmount()
    myAppeals = [appeal({ target_type: 'submission', target_id: 42 })]
    render(<AppealButton submissionId={42} label="Appeal" compact />)
    expect(screen.getByTestId('appeal-pending').style.minHeight).toBe('44px')
  })
})
