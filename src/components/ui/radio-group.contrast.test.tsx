import { render, screen } from '@testing-library/react'
import { RadioGroup } from './radio-group'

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
