import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { Textarea } from './textarea'

test('forwards onChange when the user types', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<Textarea aria-label="joke" onChange={onChange} />)
  await user.type(screen.getByLabelText('joke'), 'hi')
  expect(onChange).toHaveBeenCalled()
})

test('applies pill variant classes', () => {
  render(<Textarea aria-label="joke" variant="pill" />)
  expect(screen.getByLabelText('joke').className).toMatch(/rounded-\[18px\]/)
})

test('pill focus ring is solid brand purple, not 20% alpha (A11Y-003, >= 3:1)', () => {
  render(<Textarea aria-label="joke" variant="pill" />)
  const cls = screen.getByLabelText('joke').className
  expect(cls).toContain('focus-visible:ring-[#6A1CF6]')
  expect(cls).not.toMatch(/ring-\[#6A1CF6\]\/\d+/)
})
