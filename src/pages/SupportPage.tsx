import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import { FlowAppShell } from '@/components/FlowAppShell'
import { SUPPORT_EMAIL } from '@/content/legal/contact'
import { Seo } from '@/lib/seo'
import { useBreakpoint } from '@/hooks/useBreakpoint'

/**
 * /support — public help page with the single contact (decision D-19:
 * support@jokesfor.net for support, privacy and legal). It is also the
 * Support URL for App Store Connect, so it must work signed out.
 */

/** Text links: a 44 px tall touch target that still reads as a link (3.2). */
const LINK_STYLE: CSSProperties = {
  color: 'var(--primary)',
  fontWeight: 700,
  textDecoration: 'underline',
  textUnderlineOffset: 3,
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
  overflowWrap: 'anywhere',
}

const POLICY_LINKS: ReadonlyArray<readonly [string, string]> = [
  ['/privacy', 'Privacy policy'],
  ['/terms', 'Terms of service'],
  ['/cookie-policy', 'Cookie policy'],
  ['/childrens-privacy', "Children's privacy"],
]

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      style={{
        background: '#fff',
        border: '1px solid var(--color-border-light)',
        borderRadius: 'var(--radius-card-sm)',
        padding: 20,
      }}
    >
      <h2
        id={id}
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 800,
          fontSize: 20,
          lineHeight: 1.3,
          color: 'var(--color-flow-ink)',
          margin: '0 0 8px',
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  )
}

const BODY: CSSProperties = { fontSize: 16, lineHeight: 1.55, color: 'var(--color-text-secondary)', margin: '0 0 8px' }

export function SupportPage() {
  const { isMobile } = useBreakpoint()
  return (
    <div style={{ minHeight: '100vh', background: 'var(--color-flow-bg)' }}>
      <Seo
        title="Help and support · JokesFor"
        description={`Get help with JokesFor: contact ${SUPPORT_EMAIL}, report a joke, appeal a decision or delete your account.`}
        canonicalPath="/support"
      />
      <FlowAppShell>
        <div style={{ maxWidth: 720, margin: '0 auto', padding: isMobile ? '24px 0 32px' : '40px 0 56px' }}>
          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 900,
              fontSize: 'clamp(2rem, 6vw, 3rem)',
              letterSpacing: '-0.02em',
              lineHeight: 1.1,
              color: 'var(--color-flow-ink)',
              margin: 0,
            }}
          >
            Help and support
          </h1>
          <p style={{ ...BODY, fontSize: 18, marginTop: 8 }}>
            Questions, problems or requests about your data: one address reaches us.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 24 }}>
            <Section id="support-contact" title="Contact us">
              <p style={BODY}>
                Email us for help, privacy or legal requests. We reply by email.
              </p>
              <a href={`mailto:${SUPPORT_EMAIL}`} style={LINK_STYLE}>
                {SUPPORT_EMAIL}
              </a>
            </Section>

            <Section id="support-report" title="Report a joke or block a creator">
              <p style={BODY}>
                Open the joke and tap <strong>Report</strong>. Our moderators review every report.
              </p>
              <p style={{ ...BODY, marginBottom: 0 }}>
                To stop seeing someone's jokes, open their creator profile and tap <strong>Block</strong>. You can
                unblock them later in Settings.
              </p>
            </Section>

            <Section id="support-appeals" title="Notices and appeals">
              <p style={BODY}>
                If we remove one of your jokes or reject a submission, you get a notice with the reason. You can
                appeal within 14 days of the notice.
              </p>
              <Link to="/notifications" style={LINK_STYLE}>
                Open your notifications
              </Link>
            </Section>

            <Section id="support-delete" title="Delete your account">
              <p style={BODY}>On the web: Settings → Delete account.</p>
              <p style={BODY}>On iPhone: You → Support &amp; legal → Delete account.</p>
              <Link to="/settings" style={LINK_STYLE}>
                Open Settings
              </Link>
            </Section>

            <Section id="support-policies" title="Policies">
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
                {POLICY_LINKS.map(([to, label]) => (
                  <li key={to}>
                    <Link to={to} style={LINK_STYLE}>
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          </div>
        </div>
      </FlowAppShell>
    </div>
  )
}
