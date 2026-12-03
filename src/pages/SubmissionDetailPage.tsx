import { useEffect, useState } from 'react'
import { Seo } from '@/lib/seo'
import { ageRatingLabel } from '@/lib/taxonomy'
import { useParams, useNavigate, Link } from 'react-router'
import { ArrowLeft, Plus } from 'lucide-react'
import { FlowAppShell } from '@/components/FlowAppShell'
import { JokeRenderer } from '@/components/JokeRenderer'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { AppealButton } from '@/components/AppealButton'
import { useDraft, useAgeRatings, useContextTags, PublishedStats, toJokePayload, displayStatus } from '@/features/create'
import type { SubmissionDisplayStatus } from '@/features/create'
import { REPORT_REASONS } from '@/lib/api'

// ── Status banner config ─────────────────────────────────────────────────────

const BANNER_CONFIG: Record<SubmissionDisplayStatus, { label: string; bg: string; border: string; color: string }> = {
  draft:     { label: 'Draft',     bg: '#F3F4F6', border: '#E9E8E7', color: '#52525B' },
  pending:   { label: 'Pending',   bg: '#FEF3C7', border: '#FDE68A', color: '#92400E' },
  published: { label: 'Published', bg: '#ECFDF5', border: '#A7F3D0', color: '#065F46' },
  rejected:  { label: 'Rejected',  bg: '#FEF2F2', border: '#FEE2E2', color: '#991B1B' },
  // A published joke a moderator took down (submission status stays 'published').
  removed:   { label: 'Removed',   bg: '#FEF2F2', border: '#FEE2E2', color: '#991B1B' },
}

/** Statement-of-reasons slug from the takedown notice → the label readers pick when reporting. */
function removalReasonLabel(reason: string | null | undefined): string | null {
  if (!reason) return null
  return REPORT_REASONS.find((r) => r.value === reason)?.label ?? reason
}

function formatDate(isoString: string): string {
  try {
    return new Date(isoString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  } catch {
    return isoString
  }
}

export function SubmissionDetailPage() {
  const { draftId } = useParams<{ draftId: string }>()
  const navigate = useNavigate()

  const id = Number(draftId)
  const { data: draft, isLoading, isError } = useDraft(id)
  const { data: ageRatings } = useAgeRatings()
  const { data: contextTags } = useContextTags()
  const themeLabel = (slug: string) => contextTags?.find((t) => t.slug === slug)?.name ?? slug
  // Read once per visit: whether the appeal window is still open.
  const [openedAt] = useState(() => Date.now())
  // The editor's words for the rating ("Everyone", "Teens 13+", "Adults 18+"),
  // not the server's catalogue names ("Family-friendly"), so one rating has one name.
  const ageRatingText = draft?.ageRating
    ? ageRatingLabel(draft.ageRating, ageRatings?.find((r) => r.slug === draft.ageRating)?.name)
    : null

  // Spec §12.1: drafts are edited, not viewed — redirect to the editor.
  // Rejected drafts remain viewable (Edit-and-resubmit CTA); pending/published
  // are the normal detail-view cases.
  useEffect(() => {
    if (draft && draft.status === 'draft') {
      navigate(`/create/${id}`, { replace: true })
    }
  }, [draft, id, navigate])

  return (
    <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
      <Seo title="Your submission · JokesFor" canonicalPath={`/create/${draftId ?? ''}/view`} />
      <FlowAppShell>
        <div style={{ padding: '40px clamp(24px, 4vw, 56px)', maxWidth: 720, margin: '0 auto' }}>
          {/* Back link */}
          <Link
            to="/create"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              color: '#6A1CF6',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 14,
              textDecoration: 'none',
              minHeight: 44,
              marginBottom: 28,
            }}
          >
            <ArrowLeft size={16} />
            Back to your jokes
          </Link>

          <h1
            style={{
              margin: '0 0 20px',
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: 'clamp(1.75rem, 4vw, 2.25rem)',
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              color: 'var(--color-flow-ink)',
            }}
          >
            Your submission
          </h1>

          {/* Loading state */}
          {isLoading && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <Skeleton style={{ height: 60, borderRadius: 14 }} />
              <Skeleton style={{ height: 160, borderRadius: 18 }} />
              <Skeleton style={{ height: 80, borderRadius: 14 }} />
            </div>
          )}

          {/* Error / not found state */}
          {!isLoading && (isError || !draft) && (
            <div
              style={{
                padding: 32,
                borderRadius: 16,
                background: '#FEF2F2',
                border: '1px solid #FEE2E2',
                textAlign: 'center',
              }}
            >
              <p style={{ color: '#991B1B', fontWeight: 600, marginBottom: 12 }}>
                Submission not found or failed to load.
              </p>
              <Link to="/create" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: '#6A1CF6', fontWeight: 600, fontSize: 14 }}>
                Back to your jokes
              </Link>
            </div>
          )}

          {/* Main content */}
          {!isLoading && !isError && draft && (
            <>
              {/* Status banner */}
              {(() => {
                const cfg = BANNER_CONFIG[displayStatus(draft)]
                return (
                  <div
                    style={{
                      padding: '14px 20px',
                      borderRadius: 14,
                      background: cfg.bg,
                      border: `1px solid ${cfg.border}`,
                      color: cfg.color,
                      fontWeight: 700,
                      fontSize: 15,
                      marginBottom: 24,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    <span>{cfg.label}</span>
                    {draft.status === 'pending' && (
                      <span style={{ fontWeight: 400, fontSize: 13 }}>
                        — With our reviewers since {formatDate(draft.lastEditedAt)}
                      </span>
                    )}
                    {draft.isRemoved && draft.removedAt && (
                      <span style={{ fontWeight: 400, fontSize: 13 }}>
                        — Taken down on {formatDate(draft.removedAt)}
                      </span>
                    )}
                  </div>
                )
              })()}

              {/* Joke preview (read-only). A long unbroken word (a URL, a
                  keyboard mash) wraps instead of widening the page (QA-019). */}
              <div
                data-testid="submission-preview"
                style={{
                  padding: '20px 24px',
                  borderRadius: 18,
                  border: '1.5px solid #E9E8E7',
                  background: 'rgba(106, 28, 246, 0.04)',
                  marginBottom: 24,
                  overflowWrap: 'anywhere',
                }}
              >
                <p
                  style={{
                    margin: '0 0 12px',
                    fontSize: 11,
                    fontWeight: 600,
                    letterSpacing: '0.1em',
                    textTransform: 'uppercase',
                    color: '#6A1CF6',
                  }}
                >
                  Preview
                </p>
                <JokeRenderer
                  payload={toJokePayload(draft)}
                  revealed
                  interactive={false}
                  big
                />
              </div>

              {/* Tags */}
              {(draft.themes.length > 0 || draft.categories.length > 0 || draft.ageRating) && (
                <div style={{ marginBottom: 24, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {draft.themes.map((t) => (
                    <span
                      key={t}
                      style={{
                        fontSize: 11,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: '#F3F4F6',
                        color: '#52525B',
                      }}
                    >
                      {themeLabel(t)}
                    </span>
                  ))}
                  {draft.categories.map((c) => (
                    <span
                      key={c}
                      style={{
                        fontSize: 11,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: '#F7F0FF',
                        color: '#6A1CF6',
                      }}
                    >
                      {c}
                    </span>
                  ))}
                  {draft.ageRating && (
                    <span
                      style={{
                        fontSize: 11,
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: '#F3F4F6',
                        color: '#52525B',
                      }}
                    >
                      {ageRatingText}
                    </span>
                  )}
                </div>
              )}

              {/* Status-specific sections */}

              {/* Pending: reviewer copy (the "since" date is in the banner above) */}
              {draft.status === 'pending' && (
                <p style={{ fontSize: 14, color: '#92400E' }}>
                  We'll notify you once it's reviewed.
                </p>
              )}

              {/* Removed (taken down after publishing): reason, deadline, appeal */}
              {draft.isRemoved && (() => {
                const reason = removalReasonLabel(draft.removalReason)
                const deadline = draft.appealDeadline ?? null
                const jokeId = draft.publishedJokeId ?? null
                const windowOpen = deadline != null && new Date(deadline).getTime() > openedAt
                return (
                  <div
                    data-testid="removed-notice"
                    style={{
                      padding: '18px 20px',
                      borderRadius: 14,
                      background: '#FEF2F2',
                      border: '1px solid #FEE2E2',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      color: '#991B1B',
                      fontSize: 14,
                      lineHeight: 1.6,
                    }}
                  >
                    <p style={{ margin: 0 }}>
                      A moderator took this joke down, so readers can no longer see it.
                    </p>
                    {reason && (
                      <p style={{ margin: 0 }}>
                        <strong>Reason:</strong> {reason}
                      </p>
                    )}
                    {windowOpen && deadline && jokeId != null ? (
                      <>
                        <p style={{ margin: 0 }}>
                          If you think this was a mistake, you can appeal until {formatDate(deadline)}.
                        </p>
                        <div>
                          <AppealButton jokeId={jokeId} label="Appeal this removal" />
                        </div>
                      </>
                    ) : (
                      <p style={{ margin: 0 }}>
                        {deadline
                          ? `The 14-day appeal window closed on ${formatDate(deadline)}.`
                          : 'This removal is not eligible for appeal.'}
                      </p>
                    )}
                  </div>
                )
              })()}

              {/* Published: stats + new joke button */}
              {draft.status === 'published' && !draft.isRemoved && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <PublishedStats stats={draft.stats} />
                  {/* View public link — omitted until published joke id is available in ContentDraft */}
                  {/* TODO: add when ContentDraft exposes a publishedId field */}
                  <div>
                    <Button
                      variant="pill"
                      size="default"
                      onClick={() => navigate('/create/new')}
                    >
                      <Plus size={14} />
                      New joke
                    </Button>
                  </div>
                </div>
              )}

              {/* Rejected: rejection reason + edit link */}
              {draft.status === 'rejected' && (
                <div
                  style={{
                    padding: '18px 20px',
                    borderRadius: 14,
                    background: '#FEF2F2',
                    border: '1px solid #FEE2E2',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  {draft.rejectionReason && (
                    <p style={{ margin: 0, color: '#991B1B', fontSize: 14, lineHeight: 1.6 }}>
                      {draft.rejectionReason}
                    </p>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
                    <Link
                      to={`/create/${draft.id}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        color: '#6A1CF6',
                        fontWeight: 700,
                        fontSize: 14,
                        textDecoration: 'none',
                        minHeight: 44,
                      }}
                    >
                      Edit and resubmit
                    </Link>
                    <AppealButton submissionId={draft.id} label="Appeal this decision" />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </FlowAppShell>
    </div>
  )
}
