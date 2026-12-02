import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { SubmitConfirmModal } from './SubmitConfirmModal'

describe('SubmitConfirmModal', () => {
  it('renders when open=true', () => {
    render(<SubmitConfirmModal open onClose={vi.fn()} onConfirm={vi.fn()} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Send to moderators?')).toBeInTheDocument()
  })

  it('does not render when open=false', () => {
    render(<SubmitConfirmModal open={false} onClose={vi.fn()} onConfirm={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('calls onConfirm when Submit button clicked', () => {
    const onConfirm = vi.fn()
    render(<SubmitConfirmModal open onClose={vi.fn()} onConfirm={onConfirm} />)
    fireEvent.click(screen.getByRole('button', { name: /submit/i }))
    expect(onConfirm).toHaveBeenCalled()
  })

  it('calls onClose when Cancel button clicked', () => {
    const onClose = vi.fn()
    render(<SubmitConfirmModal open onClose={onClose} onConfirm={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('SubmitConfirmModal — pending (QA-005)', () => {
  it('shows "Submitting…" and disables both buttons while pending', () => {
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(<SubmitConfirmModal open pending onClose={onClose} onConfirm={onConfirm} />)
    const confirm = screen.getByRole('button', { name: 'Submitting…' })
    const cancel = screen.getByRole('button', { name: /cancel/i })
    expect(confirm).toBeDisabled()
    expect(cancel).toBeDisabled()
    fireEvent.click(confirm)
    fireEvent.click(cancel)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('ignores Escape while pending', () => {
    const onClose = vi.fn()
    render(<SubmitConfirmModal open pending onClose={onClose} onConfirm={vi.fn()} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})
