// Content contract for the published legal documents (D-17 / D-19:
// COPY-014, SWARM-015, legal-draft-banner-brand) and the "JokesFor" brand
// spelling across the web app.
/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import {
  children,
  cookie,
  LEGAL_EFFECTIVE,
  LEGAL_VERSION,
  privacy,
  SUPPORT_EMAIL,
  terms,
  type LegalDoc,
} from '@/content/legal'

const docs: Record<string, LegalDoc> = { privacy, terms, cookie, children }

/** Every user-visible string of a document, joined. */
function docText(doc: LegalDoc): string {
  return [
    doc.title,
    doc.version,
    doc.effective,
    ...doc.sections.flatMap((s) => [s.heading, ...s.body]),
  ].join('\n')
}

describe('legal documents are published as v1.0 (D-17)', () => {
  it('the version constants are 1.0, effective 3 December 2026', () => {
    expect(LEGAL_VERSION).toBe('1.0')
    expect(LEGAL_EFFECTIVE).toBe('3 December 2026')
  })

  it.each(Object.entries(docs))('%s carries the version, effective date and update date', (_, doc) => {
    expect(doc.version).toBe(LEGAL_VERSION)
    expect(doc.effective).toBe(LEGAL_EFFECTIVE)
    expect(doc.lastUpdated).toBe('2026-12-03')
    expect(doc).not.toHaveProperty('draftNotice')
  })

  it.each(Object.entries(docs))('%s has no draft text, stale facts or unowned domains', (_, doc) => {
    const text = docText(doc)
    expect(text).not.toMatch(/DRAFT/)
    expect(text).not.toMatch(/pending counsel/i)
    expect(text).not.toMatch(/jokesfor\.com/i)
    expect(text).not.toMatch(/jokesfor\.app/i)
    expect(text).not.toMatch(/username you choose/i)
    expect(text).not.toMatch(/Jokes For/)
  })
})

describe('single contact address (D-19)', () => {
  it('is support@jokesfor.net', () => {
    expect(SUPPORT_EMAIL).toBe('support@jokesfor.net')
  })

  it.each(Object.entries(docs))('%s names support@jokesfor.net', (_, doc) => {
    expect(docText(doc)).toContain('support@jokesfor.net')
  })
})

describe('privacy policy states the facts (D-17)', () => {
  const text = docText(privacy)

  it('names what we collect: email, hashed password and date of birth, no username', () => {
    expect(text).toMatch(/email address/)
    expect(text).toMatch(/password \(stored only as a one-way hash\)/)
    expect(text).toMatch(/date of birth/)
    expect(text).toMatch(/do not ask for a username/)
  })

  it('names the service providers and where data is processed', () => {
    for (const provider of ['Google Cloud', 'Vision SafeSearch', 'Neon', 'Resend', 'Firebase']) {
      expect(text).toContain(provider)
    }
    expect(text).toContain('United States')
  })

  it('has a changes clause', () => {
    expect(text).toMatch(/material changes .* in the app or by email before they take effect/i)
  })
})

describe('terms of service (D-17 / D-18)', () => {
  const text = docText(terms)

  it('describes moderation, notices and appeals', () => {
    expect(terms.sections.map((s) => s.heading)).toContain('Moderation, Notices and Appeals')
    expect(text).toMatch(/report any joke and block any creator/i)
    expect(text).toMatch(/statement of the reasons/)
    expect(text).toMatch(/appeal a takedown within 14 days/i)
  })

  it('discloses AI-written jokes and their label', () => {
    expect(text).toMatch(/written with AI/)
    expect(text).toContain('"AI-generated"')
  })
})

// ---------------------------------------------------------------------------
// Brand spelling: the product is "JokesFor" in every user-visible string.
// ---------------------------------------------------------------------------

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const TEXT_EXT = /\.(tsx?|css|html|json|md|svg)$/
// RegisterPage.tsx is owned by DWP-11 (its age-gate message carries the
// brand line). Remove this allowlist entry once DWP-11 is integrated.
const PENDING_OTHER_PACKAGES = new Set(['src/pages/RegisterPage.tsx'])

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

describe('brand spelling is "JokesFor" across the web app', () => {
  it('no source file (tests excluded) or index.html says "Jokes For"', () => {
    const files = [
      ...walk(path.join(ROOT, 'src')).filter((f) => TEXT_EXT.test(f) && !/\.test\.tsx?$/.test(f)),
      path.join(ROOT, 'index.html'),
    ]
    expect(files.length).toBeGreaterThan(50)
    const offenders = files
      .map((f) => path.relative(ROOT, f).split(path.sep).join('/'))
      .filter((rel) => !PENDING_OTHER_PACKAGES.has(rel))
      .filter((rel) => readFileSync(path.join(ROOT, rel), 'utf8').includes('Jokes For'))
    expect(offenders).toEqual([])
  })
})
