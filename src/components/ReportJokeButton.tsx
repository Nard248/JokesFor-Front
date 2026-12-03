import { useId, useState } from 'react'
import { useNavigate } from 'react-router'
import { Flag, Check } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { RadioGroup } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { useReportJoke } from '@/features/moderation'
import { useAuthStore } from '@/features/auth/store'
import { REPORT_REASONS, type ReportReason } from '@/lib/api'

/** "Report" ghost pill on a joke → opens a modal to report it. Auth-gated. */
export function ReportJokeButton({ jokeId }: { jokeId: number }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const navigate = useNavigate()
  const report = useReportJoke()
  const { toast } = useToast()
  const detailsId = useId()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [description, setDescription] = useState('')
  const [done, setDone] = useState(false)

  const onOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (done) return
    if (!isAuthenticated) {
      navigate('/login')
      return
    }
    // WebKit does not focus a button on click; focus it so the Modal can
    // return focus here on close.
    e.currentTarget.focus()
    setOpen(true)
  }

  const onSubmit = () => {
    if (!reason) return
    report.mutate(
      { joke: jokeId, reason, description: description.trim() || undefined },
      {
        onSuccess: () => {
          setDone(true)
          setOpen(false)
          // The dialog closing was the only feedback before (SWARM-033).
          toast({ message: 'Report received — our moderators will review it.', variant: 'success' })
        },
      },
    )
  }

  return (
    <>
      {/* A labelled ghost pill like its Save/Share/Copy neighbours on the joke
          page, 44px tall and centred in their 48px row (VIS-019, MOB-006).
          aria-disabled (not disabled) once reported, so focus returning from
          the dialog stays on it instead of dropping to <body>. */}
      <button
        type="button"
        data-testid="report-joke-button"
        aria-label={done ? 'Joke reported' : 'Report joke'}
        aria-disabled={done || undefined}
        onClick={onOpen}
        className="btn-flow-ghost"
        style={{
          height: 44,
          alignSelf: 'center',
          color: 'var(--color-text-secondary)',
          opacity: done ? 0.6 : undefined,
          cursor: done ? 'default' : undefined,
        }}
      >
        {done ? <Check size={16} aria-hidden="true" /> : <Flag size={16} aria-hidden="true" />}
        {done ? 'Reported' : 'Report'}
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Report this joke"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={onSubmit} disabled={!reason || report.isPending} data-testid="report-submit">
              {report.isPending ? 'Reporting…' : 'Submit report'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <RadioGroup
            name="report-reason"
            value={reason}
            onChange={(v) => setReason(v as ReportReason)}
            options={REPORT_REASONS.map((r) => ({ value: r.value, label: r.label }))}
            label="Why are you reporting this?"
          />
          <div>
            <label
              htmlFor={detailsId}
              style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: 6 }}
            >
              What&apos;s wrong? (optional)
            </label>
            <Textarea
              id={detailsId}
              placeholder="Add any details"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
            />
          </div>
          {report.isError && (
            <div role="alert" className="text-sm text-red-700">Could not submit. Please try again.</div>
          )}
        </div>
      </Modal>
    </>
  )
}
