import type { LegalDoc } from '@/content/legal'
import { Seo } from '@/lib/seo'

interface Props {
  doc: LegalDoc
  /** Site-relative canonical path for this legal doc's route (e.g. "/privacy"). */
  path: string
}

export function LegalDocPage({ doc, path }: Props) {
  return (
    <div
      style={{
        maxWidth: 760,
        margin: '0 auto',
        padding: 'clamp(24px, 5vw, 56px) 24px',
        fontFamily: 'inherit',
        color: 'var(--color-flow-ink)',
        lineHeight: 1.6,
      }}
    >
      <Seo
        title={`${doc.title} · JokesFor`}
        description={`Read JokesFor's ${doc.title} — last updated ${doc.lastUpdated}.`}
        canonicalPath={path}
      />
      <h1 style={{ fontSize: 'clamp(24px, 4vw, 36px)', fontWeight: 800, marginBottom: 8 }}>
        {doc.title}
      </h1>
      {/* Plain version line (D-17): published v1.0, no warning styling. The
          secondary-text token keeps contrast >= 4.5:1 (A11Y-011). */}
      <p style={{ color: 'var(--color-text-secondary)', fontSize: 14, marginBottom: 4 }}>
        Version {doc.version} · Effective {doc.effective}
      </p>
      <p style={{ color: 'var(--color-text-secondary)', fontSize: 14, marginBottom: 40 }}>
        Last updated: {doc.lastUpdated}
      </p>

      {doc.sections.map((section) => (
        <section key={section.heading} style={{ marginBottom: 32 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>{section.heading}</h2>
          {section.body.map((paragraph, idx) => (
            <p key={idx} style={{ marginBottom: 10 }}>
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </div>
  )
}
