import { describe, it, expect } from 'vitest'
import { contrastRatio, readableTextOn } from './contrast'

describe('contrast helpers', () => {
  it('measures black on white as 21:1', () => {
    expect(contrastRatio('#000', '#ffffff')).toBeCloseTo(21, 1)
  })

  it('keeps a swatch text colour that already passes 4.5:1', () => {
    expect(readableTextOn('#6A1CF6', '#FFFFFF')).toBe('#FFFFFF')
    expect(readableTextOn('#CAFD00', '#3A4A00')).toBe('#3A4A00')
  })

  it('swaps white on the light Surreal swatch (2.6:1) for ink (WP-10 r1b)', () => {
    expect(contrastRatio('#AC8EFF', '#FFFFFF')!).toBeLessThan(4.5)
    const fg = readableTextOn('#AC8EFF', '#FFFFFF')
    expect(fg).toBe('#1A1A1A')
    expect(contrastRatio('#AC8EFF', fg)!).toBeGreaterThanOrEqual(4.5)
  })

  it('leaves unparseable colours alone', () => {
    expect(readableTextOn('var(--x)', '#fff')).toBe('#fff')
  })
})
