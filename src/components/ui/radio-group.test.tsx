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

test('without a legend the group is named by the label (aria-label)', () => {
  render(<RadioGroup name="age" value={null} onChange={() => {}} options={opts} label="Age rating" />)
  expect(screen.getByRole('radiogroup', { name: 'Age rating' })).toBeInTheDocument()
  expect(document.querySelector('legend')).toBeNull()
})

test('a legend is rendered visibly and names the group', () => {
  render(
    <RadioGroup
      name="age" value={null} onChange={() => {}} options={opts}
      label="unused" legend="Age rating (required)" required
    />,
  )
  const group = screen.getByRole('radiogroup', { name: 'Age rating (required)' })
  expect(group).toHaveAttribute('aria-required', 'true')
  expect(group).not.toHaveAttribute('aria-label')
  expect(screen.getByText('Age rating (required)').tagName).toBe('LEGEND')
})

test('option descriptions are shown', () => {
  render(
    <RadioGroup
      name="age" value={null} onChange={() => {}} label="Age rating"
      options={[{ value: 'teen', label: 'Teen', description: 'Sharper edges.' }]}
    />,
  )
  expect(screen.getByText('Sharper edges.')).toBeInTheDocument()
})

test('an error is announced and linked to the group; a stable id is applied', () => {
  render(
    <RadioGroup
      id="my-group" name="age" value={null} onChange={() => {}} options={opts}
      label="Age rating" error="Pick one."
    />,
  )
  const group = screen.getByRole('radiogroup', { name: 'Age rating' })
  expect(group.id).toBe('my-group')
  expect(group).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('alert')).toHaveTextContent('Pick one.')
  expect(group).toHaveAttribute('aria-describedby', 'my-group-error')
})
