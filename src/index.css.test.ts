// Static contract test for the global stylesheet.
// jsdom does not apply real CSS cascade / media queries, so these assertions
// read the source file and pin the rules that the overnight UI hardening
// (WP-08) introduced. Each block names the finding it guards.
/// <reference types="node" />
// Read with fs rather than `?raw`: Vitest stubs CSS imports to an empty string.
import { readFileSync } from 'node:fs'

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url))
const css = read('./index.css').toString('utf8')

describe('index.css global contract', () => {
  it('A11Y-003: no 50%-alpha outline colour on every element', () => {
    expect(css).not.toMatch(/outline-ring\/50/)
  })

  it('A11Y-003: a solid 3px :focus-visible ring in the brand ring colour', () => {
    const rule = css.match(/(^|\n)\s*:focus-visible\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![2]).toMatch(/outline:\s*3px solid var\(--ring\)/)
    expect(rule![2]).toMatch(/outline-offset:\s*2px/)
    // --ring stays the brand purple, so the indicator is >= 3:1 on Flow surfaces.
    expect(css).toMatch(/--ring:\s*#6A1CF6/)
  })
})
