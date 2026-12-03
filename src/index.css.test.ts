// Static contract test for the global stylesheet and the static document head.
// jsdom does not apply real CSS cascade / media queries, so these assertions
// read the source files and pin the rules that the overnight UI hardening
// (WP-08) introduced. Each block names the finding it guards.
/// <reference types="node" />
// Read with fs rather than `?raw`: Vitest stubs CSS imports to an empty string.
import { readFileSync } from 'node:fs'

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url))
const css = read('./index.css').toString('utf8')
const html = read('../index.html').toString('utf8')
const ogPng = read('../public/og-default.png')

/** Bodies of every `@media (<query>) { … }` block whose query matches. */
function mediaBlocks(source: string, query: RegExp): string[] {
  const blocks: string[] = []
  const re = /@media\s*\(([^)]*)\)\s*\{/g
  let m: RegExpExecArray | null
  while ((m = re.exec(source))) {
    if (!query.test(m[1])) continue
    let depth = 1
    let i = re.lastIndex
    for (; i < source.length && depth > 0; i++) {
      if (source[i] === '{') depth++
      else if (source[i] === '}') depth--
    }
    blocks.push(source.slice(re.lastIndex, i - 1))
  }
  return blocks
}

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

  it('A11Y-003: a white halo fills the offset gap so the ring shows on purple surfaces', () => {
    const rule = css.match(/(^|\n)\s*:focus-visible\s*\{([^}]*)\}/)
    expect(rule![2]).toMatch(/box-shadow:\s*0 0 0 2px #fff/)
  })

  it('MOB-004: phone fields are 16px inside a max-width 639px media query', () => {
    const phone = mediaBlocks(css, /max-width:\s*639(\.98)?px/).join('\n')
    expect(phone).toMatch(
      /input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\):not\(\[maxlength="1"\]\),\s*select,\s*textarea\s*\{\s*font-size:\s*16px !important;/,
    )
  })

  it('MOB-004 regression: one-character OTP boxes keep their 20px digits', () => {
    const phone = mediaBlocks(css, /max-width:\s*639(\.98)?px/).join('\n')
    expect(phone).toMatch(/:not\(\[maxlength="1"\]\)/)
  })

  it('MOB-010: scroll padding clears the sticky header and the phone tab bar', () => {
    const wide = mediaBlocks(css, /min-width:\s*640px/).join('\n')
    expect(wide).toMatch(/scroll-padding-top:\s*104px/)
    const phone = mediaBlocks(css, /max-width:\s*639(\.98)?px/).join('\n')
    expect(phone).toMatch(/scroll-padding-top:\s*72px/)
    expect(phone).toMatch(/scroll-padding-bottom:\s*calc\(var\(--consent-h, 0px\) \+ 72px\)/)
  })

  it('MOB-014: primary buttons centre their label, also when it wraps', () => {
    const rule = css.match(/\n\.btn-flow-primary\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![1]).toMatch(/justify-content:\s*center/)
    expect(rule![1]).toMatch(/text-align:\s*center/)
  })

  it('WP-08 regression: primary button labels may wrap, so long labels never force horizontal scroll on phones', () => {
    // A global nowrap made "Create account & start setup" 266px wide and pushed
    // the register step-2 row to 412px at 320–390px viewports.
    const rule = css.match(/\n\.btn-flow-primary\s*\{([^}]*)\}/)
    expect(rule![1]).not.toMatch(/white-space:\s*nowrap/)
  })

  it('VIS-005: hover states for chips, nav links, ghost and card buttons, pointer devices only', () => {
    const hover = mediaBlocks(css, /hover:\s*hover/).join('\n')
    expect(hover).toMatch(/button\[aria-pressed\]:not\(:disabled\):hover/)
    expect(hover).toMatch(/header nav a:hover/)
    expect(hover).toMatch(/\.btn-flow-ghost:not\(:disabled\):hover/)
    expect(hover).toMatch(/article button:not\(:disabled\):hover/)
    // Studio status tabs (role=tab) had no hover at all.
    expect(hover).toMatch(/\[role="tab"\]:not\(\[aria-selected="true"\]\):not\(:disabled\):hover/)
    expect(hover).toMatch(/inset 0 0 0 1px var\(--color-purple-light\)/)
  })

  it('VIS-013: danger / success status tokens exist', () => {
    expect(css).toMatch(/--color-danger:\s*#A02B16;/)
    expect(css).toMatch(/--color-danger-bg:\s*rgba\(214, 67, 43, 0\.08\);/)
    expect(css).toMatch(/--color-success:\s*#1E7A34;/)
  })

  it('VIS-009: the AI / provenance meta tag is at least 12px', () => {
    const rule = css.match(/\n\.tag-flow\.meta\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    const size = Number(rule![1].match(/font-size:\s*(\d+)px/)?.[1])
    expect(size).toBeGreaterThanOrEqual(12)
    const lang = css.match(/\.tag-flow\.meta \[lang\]\s*\{([^}]*)\}/)
    expect(Number(lang![1].match(/font-size:\s*(\d+)px/)?.[1])).toBeGreaterThanOrEqual(12)
  })

  it('PERF-002: metric-matched fallback faces sit right after each web font', () => {
    expect(css).toMatch(/--font-sans:\s*"Plus Jakarta Sans", "Plus Jakarta Sans Fallback",/)
    expect(css).toMatch(/--font-display:\s*"Epilogue", "Epilogue Fallback",/)
    for (const family of ['Epilogue Fallback', 'Plus Jakarta Sans Fallback']) {
      const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].filter((f) =>
        f[1].includes(`font-family: "${family}"`),
      )
      expect(faces.length).toBe(2)
      for (const [, body] of faces) {
        expect(body).toMatch(/src:\s*local\("Arial/)
        expect(body).toMatch(/size-adjust:\s*\d+(\.\d+)?%/)
        expect(body).toMatch(/ascent-override:\s*\d+(\.\d+)?%/)
        expect(body).toMatch(/descent-override:\s*\d+(\.\d+)?%/)
      }
    }
  })
})

describe('index.html static head', () => {
  it('PERF-002: the Google Fonts stylesheet does not block render', () => {
    const fontLinks = [...html.matchAll(/<link[^>]*fonts\.googleapis\.com\/css2[^>]*>/g)].map((m) => m[0])
    // Only two references: the preload (swapped to a stylesheet on load) and the <noscript> copy.
    expect(fontLinks).toHaveLength(2)
    expect(fontLinks[0]).toMatch(/rel="preload" as="style"/)
    expect(fontLinks[0]).toMatch(/onload="this\.onload=null;this\.rel='stylesheet'"/)
    expect(html).toMatch(/<noscript><link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2/)
  })

  it('SWARM-026: og:image and twitter:image are the 1200x630 PNG, not the SVG banner', () => {
    expect(html).not.toMatch(/banner_purple\.svg/)
    expect(html).toMatch(/<meta property="og:image" content="https:\/\/jokesforfront\.web\.app\/og-default\.png" \/>/)
    expect(html).toMatch(/<meta name="twitter:image" content="https:\/\/jokesforfront\.web\.app\/og-default\.png" \/>/)
    expect(html).toMatch(/<meta property="og:image:width" content="1200" \/>/)
    expect(html).toMatch(/<meta property="og:image:height" content="630" \/>/)
  })

  it('SWARM-026: public/og-default.png really is a 1200x630 PNG', () => {
    // PNG signature, then the IHDR chunk: width and height are big-endian u32 at 16 and 20.
    expect(ogPng.subarray(1, 4).toString('latin1')).toBe('PNG')
    expect(ogPng.readUInt32BE(16)).toBe(1200)
    expect(ogPng.readUInt32BE(20)).toBe(630)
  })

  it('VIS-018 regression: .tag-flow grows when its label wraps at 320px (no fixed height)', () => {
    const rule = css.match(/\n\.tag-flow\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![1]).toMatch(/min-height:\s*22px/)
    expect(rule![1]).not.toMatch(/(^|[^-])height:\s*22px/)
  })

  it('A11Y-003 regression: the search input opts out of the global white halo (it painted over the wrapper focus border)', () => {
    const search = read('./pages/search.css').toString('utf8')
    const rule = search.match(/\.joke-search-input-wrap input\s*\{([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule![1]).toMatch(/box-shadow:\s*none/)
    expect(search).toMatch(/\.joke-search-input-wrap:focus-within\s*\{[^}]*border-color:\s*#6a1cf6/)
  })

  it('VIS-005 regression: card links, text links/buttons and .hoverable controls change on hover (pointer devices only)', () => {
    const hover = mediaBlocks(css, /hover:\s*hover/).join('\n')
    expect(hover).toMatch(/\.hoverable:not\(:disabled\):hover/)
    expect(hover).toMatch(/a:hover > article\s*\{[^}]*outline:\s*2px solid/)
    expect(hover).toMatch(/\.tap44:not\(:disabled\):hover\s*\{[^}]*text-decoration:\s*underline/)
  })

  it('MOB-006: dialog buttons are 44px tall on touch (coarse pointers only)', () => {
    const touch = mediaBlocks(css, /pointer:\s*coarse/).join('\n')
    expect(touch).toMatch(/\[role="dialog"\] button\s*\{\s*min-height:\s*44px;/)
  })

  it('WP-25 r1b: .tap44 gives mouse pointers a 24px hit area outside the coarse-pointer block', () => {
    const coarse = mediaBlocks(css, /pointer:\s*coarse/).join('\n')
    const outside = css.replace(coarse, '')
    expect(outside).toMatch(/\.tap44::after\s*\{[^}]*height:\s*24px/)
    expect(coarse).toMatch(/\.tap44::after\s*\{[^}]*height:\s*44px/)
    // The 44px touch rule must come later so it wins for coarse pointers.
    expect(css.indexOf('height: 24px;')).toBeLessThan(css.indexOf('height: 44px;\n    min-width: 44px;'))
  })
})
