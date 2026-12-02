import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RadioGroup } from './radio-group'

const opts = [
  { value: 'kid-safe', label: 'Kid-safe' },
  { value: 'teen', label: 'Teen' },
]

test('renders options and reflects selection', () => {
  render(<RadioGroup name="age" value="teen" onChange={() => {}} options={opts} label="Age rating" />)
  expect(screen.getByRole('radio', { name: 'Teen' })).toBeChecked()
  expect(screen.getByRole('radio', { name: 'Kid-safe' })).not.toBeChecked()
})

test('fires onChange with the selected value', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<RadioGroup name="age" value="teen" onChange={onChange} options={opts} label="Age rating" />)
  await user.click(screen.getByRole('radio', { name: 'Kid-safe' }))
  expect(onChange).toHaveBeenCalledWith('kid-safe')
})

test('option descriptions use the secondary text token, which keeps 4.5:1 on the selected tint', () => {
  render(
    <RadioGroup
      name="age"
      value="teen"
      onChange={() => {}}
      options={[{ value: 'teen', label: 'Teen', description: 'Minimum age: 13' }]}
      label="Age rating"
    />,
  )
  const desc = screen.getByText('Minimum age: 13')
  expect(desc.className).toContain('text-[var(--color-text-secondary)]')
  expect(desc.className).not.toContain('#6B7280')
})
