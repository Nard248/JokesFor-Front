/** Published version of the legal documents (D-17: v1.0, no DRAFT banner). */
export const LEGAL_VERSION = '1.0'
/** Date the current version takes effect, as shown to readers. */
export const LEGAL_EFFECTIVE = '3 December 2026'

export interface LegalDoc {
  title: string
  lastUpdated: string
  version: string
  effective: string
  sections: {
    heading: string
    body: string[]
  }[]
}
