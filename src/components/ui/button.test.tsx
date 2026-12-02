import { render, screen } from '@testing-library/react'
import { Button } from './button'

// A11Y-003: the focus ring must be opaque. A /50 (or /20) alpha ring on the
// brand purple measured 2.1–2.5:1 against Flow surfaces, under the 3:1 minimum.
function focusRingClasses(className: string): string[] {
  return className.split(/\s+/).filter((c) => c.startsWith('focus-visible:ring'))
}

test('default variant draws a full-opacity 3px focus ring', () => {
  render(<Button>Save</Button>)
  const rings = focusRingClasses(screen.getByRole('button', { name: 'Save' }).className)
  expect(rings).toContain('focus-visible:ring-ring')
  expect(rings).toContain('focus-visible:ring-[3px]')
  expect(rings.some((c) => c.includes('/50'))).toBe(false)
})

test('destructive variant focus ring has no alpha either', () => {
  render(<Button variant="destructive">Delete</Button>)
  const rings = focusRingClasses(screen.getByRole('button', { name: 'Delete' }).className)
  expect(rings).toContain('focus-visible:ring-destructive')
  expect(rings.some((c) => /\/\d+$/.test(c))).toBe(false)
})
