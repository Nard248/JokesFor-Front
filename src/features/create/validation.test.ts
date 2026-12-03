import { validate, isBlank, AGE_RATING_REQUIRED_MESSAGE } from './validation'
import type { FormatRule } from './types'
import type { JokePayload } from '@/components/JokeRenderer'

// ── FormatRule fixtures ──

const onelineRule: FormatRule = {
  id: 1,
  slug: 'oneliner',
  name: 'One-liner',
  description: 'A single witty sentence.',
  required_fields: ['text'],
  forbidden_fields: ['setup', 'punchline', 'lines'],
  constraints: {},
}

const setupRule: FormatRule = {
  id: 2,
  slug: 'setup',
  name: 'Setup → Punchline',
  description: 'Classic two-part joke.',
  required_fields: ['setup', 'punchline'],
  forbidden_fields: ['text', 'lines'],
  constraints: {},
}

const antiRule: FormatRule = {
  id: 5,
  slug: 'anti',
  name: 'Anti-joke',
  description: 'Subverts expectations.',
  required_fields: ['setup', 'punchline'],
  forbidden_fields: ['text', 'lines'],
  constraints: {},
}

const knockRule: FormatRule = {
  id: 3,
  slug: 'knock',
  name: 'Knock-knock',
  description: 'Call-and-response format.',
  required_fields: ['lines'],
  forbidden_fields: ['text', 'setup', 'punchline'],
  constraints: { min_lines: 4, max_lines: 8, max_line_chars: 200 },
}

const storyRule: FormatRule = {
  id: 4,
  slug: 'story',
  name: 'Story',
  description: 'Narrative joke.',
  required_fields: ['text'],
  forbidden_fields: ['setup', 'punchline', 'lines'],
  constraints: { min_text_words: 30 },
}

// ── isBlank ──

test('isBlank returns true for empty string', () => {
  expect(isBlank('')).toBe(true)
})

test('isBlank returns true for whitespace-only string', () => {
  expect(isBlank('   ')).toBe(true)
})

test('isBlank returns false for a non-empty string', () => {
  expect(isBlank('hello')).toBe(false)
})

test('isBlank returns true for null/undefined', () => {
  expect(isBlank(null)).toBe(true)
  expect(isBlank(undefined)).toBe(true)
})

// ── required_fields ──

test('oneliner: missing text → error on "text"', () => {
  const payload: JokePayload = { format: 'oneliner', text: '', setup: '', punchline: '', lines: null, media: null }
  const errors = validate(payload, onelineRule)
  expect(errors).toHaveProperty('text')
  expect(Object.keys(errors)).toHaveLength(1)
})

test('setup: missing setup and punchline → errors on both fields', () => {
  const payload: JokePayload = { format: 'setup', text: '', setup: '', punchline: '', lines: null, media: null }
  const errors = validate(payload, setupRule)
  expect(errors).toHaveProperty('setup')
  expect(errors).toHaveProperty('punchline')
})

test('anti: missing setup and punchline → errors on both fields', () => {
  const payload: JokePayload = { format: 'anti', text: '', setup: '', punchline: '', lines: null, media: null }
  const errors = validate(payload, antiRule)
  expect(errors).toHaveProperty('setup')
  expect(errors).toHaveProperty('punchline')
})

// ── forbidden_fields ──

test('oneliner: forbidden field "setup" present → error', () => {
  const payload: JokePayload = {
    format: 'oneliner',
    text: 'I told my wife she should embrace her mistakes.',
    setup: 'Should not be here',
    punchline: '',
    lines: null,
    media: null,
  }
  const errors = validate(payload, onelineRule)
  expect(errors).toHaveProperty('setup')
})

test('knock: forbidden field "text" present → error', () => {
  const payload: JokePayload = {
    format: 'knock',
    text: 'Should not be here',
    setup: '',
    punchline: '',
    lines: ['Knock knock', "Who's there?", 'Cow', 'Moo'],
    media: null,
  }
  const errors = validate(payload, knockRule)
  expect(errors).toHaveProperty('text')
})

// ── constraints: knock ──

test('knock: too few lines (< 4) → error on "lines"', () => {
  const payload: JokePayload = {
    format: 'knock',
    text: '',
    setup: '',
    punchline: '',
    lines: ['Knock knock', "Who's there?"],
    media: null,
  }
  const errors = validate(payload, knockRule)
  expect(errors).toHaveProperty('lines')
})

test('knock: too many lines (> 8) → error on "lines"', () => {
  const lines = Array.from({ length: 9 }, (_, i) => `line ${i + 1}`)
  const payload: JokePayload = { format: 'knock', text: '', setup: '', punchline: '', lines, media: null }
  const errors = validate(payload, knockRule)
  expect(errors).toHaveProperty('lines')
})

test('knock: a line exceeding max_line_chars → error on "lines"', () => {
  const longLine = 'a'.repeat(201)
  const payload: JokePayload = {
    format: 'knock',
    text: '',
    setup: '',
    punchline: '',
    lines: ['Knock knock', "Who's there?", 'Cow', longLine],
    media: null,
  }
  const errors = validate(payload, knockRule)
  expect(errors).toHaveProperty('lines')
})

test('knock: valid 4 lines each ≤ 200 chars → no error', () => {
  const payload: JokePayload = {
    format: 'knock',
    text: '',
    setup: '',
    punchline: '',
    lines: ['Knock knock', "Who's there?", 'Cow', 'Moo — I interrupted you!'],
    media: null,
  }
  const errors = validate(payload, knockRule)
  expect(errors).not.toHaveProperty('lines')
  expect(Object.keys(errors)).toHaveLength(0)
})

// ── constraints: story ──

test('story: text with fewer than 30 words → error on "text"', () => {
  const payload: JokePayload = {
    format: 'story',
    text: 'This is a short text with only a few words here.',
    setup: '',
    punchline: '',
    lines: null,
    media: null,
  }
  const errors = validate(payload, storyRule)
  expect(errors).toHaveProperty('text')
})

test('story: text with 30+ words → no error', () => {
  const words = Array.from({ length: 30 }, (_, i) => `word${i + 1}`).join(' ')
  const payload: JokePayload = { format: 'story', text: words, setup: '', punchline: '', lines: null, media: null }
  const errors = validate(payload, storyRule)
  expect(Object.keys(errors)).toHaveLength(0)
})

// ── fully-valid payloads → empty error object ──

test('oneliner: valid payload → no errors', () => {
  const payload: JokePayload = {
    format: 'oneliner',
    text: 'I told my wife she should embrace her mistakes. She gave me a hug.',
    setup: '',
    punchline: '',
    lines: null,
    media: null,
  }
  expect(validate(payload, onelineRule)).toEqual({})
})

test('setup: valid payload → no errors', () => {
  const payload: JokePayload = {
    format: 'setup',
    text: '',
    setup: "Why don't scientists trust atoms?",
    punchline: 'Because they make up everything!',
    lines: null,
    media: null,
  }
  expect(validate(payload, setupRule)).toEqual({})
})

// ── observ format ──

const observRule: FormatRule = {
  id: 6,
  slug: 'observ',
  name: 'Observational',
  description: "A wry observation about everyday life.",
  required_fields: ['text'],
  forbidden_fields: ['setup', 'punchline', 'lines'],
  constraints: {},
}

test('observ: valid payload with text → no errors', () => {
  const payload: JokePayload = {
    format: 'observ',
    text: 'Have you ever noticed how airports have moving walkways but everyone still sprints?',
    setup: '',
    punchline: '',
    lines: null,
    media: null,
  }
  expect(validate(payload, observRule)).toEqual({})
})

test('observ: blank text → error on "text"', () => {
  const payload: JokePayload = {
    format: 'observ',
    text: '',
    setup: '',
    punchline: '',
    lines: null,
    media: null,
  }
  const errors = validate(payload, observRule)
  expect(errors).toHaveProperty('text')
})

// ── forbidden-field for setup format ──

test('setup: payload with text populated (forbidden) → error on "text"', () => {
  const payload: JokePayload = {
    format: 'setup',
    text: 'This text should not be here',
    setup: "Why don't scientists trust atoms?",
    punchline: 'Because they make up everything!',
    lines: null,
    media: null,
  }
  const errors = validate(payload, setupRule)
  expect(errors).toHaveProperty('text')
})

// ── message precedence: required wins over constraint ──

test('knock: null lines → "required" message wins over constraint message', () => {
  const payload: JokePayload = {
    format: 'knock',
    text: '',
    setup: '',
    punchline: '',
    lines: null,
    media: null,
  }
  const errors = validate(payload, knockRule)
  expect(errors).toHaveProperty('lines')
  // The required message (which names the format's minimum) is kept; the
  // constraint branch does not run once a required error exists.
  expect(errors['lines']).toBe('Add at least 4 lines.')
})

test('story: empty text → "required" message wins over min_text_words constraint', () => {
  const payload: JokePayload = {
    format: 'story',
    text: '',
    setup: '',
    punchline: '',
    lines: null,
    media: null,
  }
  const errors = validate(payload, storyRule)
  expect(errors).toHaveProperty('text')
  expect(errors['text']).toBe('Write your joke first.')
  expect(errors['text']).not.toMatch(/30 words/i)
})

// ── plain-language messages (UXC-008 / COPY-005) ──

const emptyPayload = (format: JokePayload['format']): JokePayload => ({
  format, text: '', setup: '', punchline: '', lines: null, media: null,
})

test('messages tell the writer what to do, not which key is missing', () => {
  expect(validate(emptyPayload('oneliner'), onelineRule)).toEqual({ text: 'Write your joke first.' })
  expect(validate(emptyPayload('setup'), setupRule)).toEqual({
    setup: 'Write the setup.',
    punchline: 'Add the punchline.',
  })
  expect(validate(emptyPayload('knock'), knockRule)).toEqual({ lines: 'Add at least 4 lines.' })
})

test('missing media asks for a file', () => {
  const imageRule: FormatRule = {
    id: 7, slug: 'image', name: 'Image', description: '',
    required_fields: ['media'], forbidden_fields: [], constraints: { max_media: 1 },
  }
  expect(validate(emptyPayload('image'), imageRule)).toEqual({ media: 'Add a file.' })
})

test('constraint messages are plain sentences', () => {
  const twoLines: JokePayload = { ...emptyPayload('knock'), lines: ['Knock knock', "Who's there?"] }
  expect(validate(twoLines, knockRule).lines).toBe('Add at least 4 lines.')
  const nine: JokePayload = { ...emptyPayload('knock'), lines: Array.from({ length: 9 }, (_, i) => `l${i}`) }
  expect(validate(nine, knockRule).lines).toBe('Use 8 lines or fewer.')
  const short: JokePayload = { ...emptyPayload('story'), text: 'Only five words in here.' }
  expect(validate(short, storyRule).text).toBe('Write at least 30 words (you have 5).')
})

test('no message uses developer wording', () => {
  const all = [
    ...Object.values(validate(emptyPayload('oneliner'), onelineRule)),
    ...Object.values(validate(emptyPayload('setup'), setupRule)),
    ...Object.values(validate(emptyPayload('knock'), knockRule)),
    ...Object.values(validate({ ...emptyPayload('oneliner'), text: 'x', setup: 'y' }, onelineRule)),
  ]
  for (const msg of all) {
    expect(msg).not.toMatch(/is required|must not be set|attachment/)
    expect(msg).toMatch(/^[A-Z]/)
  }
})

// ── age rating (D-08) ──

test('a null age rating gives "Choose who this joke is for."', () => {
  const valid: JokePayload = { ...emptyPayload('oneliner'), text: 'A complete joke.' }
  expect(AGE_RATING_REQUIRED_MESSAGE).toBe('Choose who this joke is for.')
  expect(validate(valid, onelineRule, { ageRating: null })).toEqual({
    ageRating: 'Choose who this joke is for.',
  })
  expect(validate(valid, onelineRule, { ageRating: '' })).toHaveProperty('ageRating')
})

test('a chosen age rating, or no meta at all, adds no age-rating error', () => {
  const valid: JokePayload = { ...emptyPayload('oneliner'), text: 'A complete joke.' }
  expect(validate(valid, onelineRule, { ageRating: 'teen' })).toEqual({})
  expect(validate(valid, onelineRule)).toEqual({})
  expect(validate(valid, onelineRule, {})).toEqual({})
})

// ── knock-knock seeded blank lines (WP-20 r1b) ──

test('knock: the seeded opener plus two blank lines is not 4 lines → "Add at least 4 lines."', () => {
  const payload: JokePayload = { format: 'knock', text: '', setup: '', punchline: '', lines: ['Knock, knock.', "Who's there?", '', '  '], media: null }
  expect(validate(payload, knockRule).lines).toBe('Add at least 4 lines.')
})

test('knock: four written lines pass', () => {
  const payload: JokePayload = { format: 'knock', text: '', setup: '', punchline: '', lines: ['Knock, knock.', "Who's there?", 'Lettuce.', 'Lettuce who?'], media: null }
  expect(validate(payload, knockRule).lines).toBeUndefined()
})

// ── D-14 text limits (QA-019) ──

test('oneliner: 281 Armenian letters exceed max_text_chars 280; 280 pass', () => {
  const rule: FormatRule = { ...onelineRule, constraints: { max_text_chars: 280 } }
  const over: JokePayload = { ...emptyPayload('oneliner'), text: 'Հ'.repeat(281) }
  expect(validate(over, rule).text).toBe('Keep the joke text to 280 characters or fewer (now 281).')
  expect(validate({ ...over, text: 'Հ'.repeat(280) }, rule).text).toBeUndefined()
})

test('length caps count an emoji as one character, like the server', () => {
  const rule: FormatRule = { ...onelineRule, constraints: { max_text_chars: 280 } }
  const emoji: JokePayload = { ...emptyPayload('oneliner'), text: '😂'.repeat(280) }
  expect(validate(emoji, rule).text).toBeUndefined()
})

test('setup: setup and punchline are capped separately', () => {
  const rule: FormatRule = { ...setupRule, constraints: { max_setup_chars: 500, max_punchline_chars: 500 } }
  const payload: JokePayload = { ...emptyPayload('setup'), setup: 'x'.repeat(501), punchline: 'y'.repeat(1200) }
  const errors = validate(payload, rule)
  expect(errors.setup).toBe('Keep the setup to 500 characters or fewer (now 501).')
  expect(errors.punchline).toBe('Keep the punchline to 500 characters or fewer (now 1,200).')
})
