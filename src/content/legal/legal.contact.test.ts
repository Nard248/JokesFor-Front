import { describe, expect, it } from 'vitest'
import { children, cookie, privacy, terms } from './index'
import { SUPPORT_EMAIL } from './contact'

// D-19: one public contact. The policies used to name privacy@ and legal@
// jokesfor.com while /support said one address reaches us.
describe('legal pages name the single support contact', () => {
  const docs = { privacy, terms, cookie, children }

  for (const [name, doc] of Object.entries(docs)) {
    it(`${name} names no address other than ${SUPPORT_EMAIL}`, () => {
      const text = doc.sections.flatMap((s) => s.body).join('\n')
      const emails = text.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []
      expect(emails.length).toBeGreaterThan(0)
      for (const email of emails) expect(email).toBe(SUPPORT_EMAIL)
    })
  }
})
