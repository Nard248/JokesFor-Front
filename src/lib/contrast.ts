/**
 * WCAG 2.x contrast helpers for colours that arrive as data (e.g. the vibe
 * swatches seeded on the server), where a pairing can't be checked at design
 * time.
 */

/** Relative luminance of a #rgb / #rrggbb colour, or null if it can't be parsed. */
export function luminance(hex: string): number | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Contrast ratio between two hex colours (1–21), or null if either can't be parsed. */
export function contrastRatio(a: string, b: string): number | null {
  const la = luminance(a)
  const lb = luminance(b)
  if (la === null || lb === null) return null
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

/** Ink (--color-flow-ink) and white: the two text colours a swatch may fall back to. */
const INK = '#1A1A1A'
const WHITE = '#FFFFFF'

/**
 * The preferred text colour when it reaches 4.5:1 on `bg` (WCAG 1.4.3 normal
 * text); otherwise whichever of ink or white contrasts more. Unparseable input
 * keeps the preferred colour.
 */
export function readableTextOn(bg: string, preferred: string): string {
  const ratio = contrastRatio(bg, preferred)
  if (ratio === null || ratio >= 4.5) return preferred
  return (contrastRatio(bg, INK) ?? 0) >= (contrastRatio(bg, WHITE) ?? 0) ? INK : WHITE
}
