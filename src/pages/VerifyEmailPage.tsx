import { useEffect, useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Loader2 } from 'lucide-react'
import { useVerifyEmail, useResendVerification } from '@/features/auth'
import { useUpdateIdentity } from '@/features/profile'
import { parseAuthError } from '@/features/auth/parseAuthError'
import { trackVerify } from '@/features/auth/analytics'
import { OtpInput } from '@/components/ui/otp-input'
import { Seo } from '@/lib/seo'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import { safeReturnTo } from '@/lib/safeReturnTo'

const COOLDOWN_SECONDS = 45

/** Written by RegisterPage (gated mode); see PENDING_IDENTITY_KEY there. */
const PENDING_IDENTITY_KEY = 'jokesfor-pending-identity'

interface PendingIdentity {
  firstName?: string
  handle?: string
}

/** The name/handle stashed at registration for THIS email, or null. */
function readStashedIdentity(email: string | null): PendingIdentity | null {
  if (!email) return null
  try {
    const raw = sessionStorage.getItem(PENDING_IDENTITY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { email?: string; firstName?: string; handle?: string }
    if (parsed.email?.toLowerCase() !== email.toLowerCase()) return null
    return { firstName: parsed.firstName, handle: parsed.handle }
  } catch {
    return null
  }
}

function clearStashedIdentity() {
  try {
    sessionStorage.removeItem(PENDING_IDENTITY_KEY)
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

/** The server's reason for a rejected display_name (e.g. too long), if any. */
function displayNameError(err: unknown): string | null {
  const data = (err as { response?: { status?: number; data?: { display_name?: unknown } } })?.response
  if (data?.status !== 400) return null
  const msg = data.data?.display_name
  if (Array.isArray(msg) && typeof msg[0] === 'string') return msg[0]
  return typeof msg === 'string' ? msg : null
}

export function VerifyEmailPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const email = params.get('email')
  // Validated (D-06): only a local path; otherwise the new user goes to /flow.
  const returnTo = safeReturnTo(params.get('returnTo'))
  const sendFailed = params.get('sendFailed') === '1'

  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [locked, setLocked] = useState(false) // 429 on verify → must resend
  const [cooldown, setCooldown] = useState(sendFailed ? 0 : COOLDOWN_SECONDS)
  const submitting = useRef(false)

  const verify = useVerifyEmail()
  const resend = useResendVerification()
  const updateIdentity = useUpdateIdentity()
  const { toast } = useToast()

  // Profile fields carried from registration (gated mode) — applied after the
  // code is confirmed. Router state first; after a hard refresh of this
  // screen, the copy RegisterPage stashed in sessionStorage for this email.
  const location = useLocation()
  const pendingProfile =
    (location.state as PendingIdentity | null) ?? readStashedIdentity(email)

  // Track screen view on mount
  useEffect(() => {
    trackVerify('verify_screen_viewed')
  }, [])

  // Cooldown countdown
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  if (!email) return <Navigate to="/register" replace />

  const submit = async (value: string) => {
    if (submitting.current || locked) return
    if (!/^\d{6}$/.test(value)) { setError('Enter the 6-digit code.'); return }
    submitting.current = true
    setError(null)
    try {
      await verify.mutateAsync({ email, code: value })
      // Session is now established (useVerifyEmail set the token). Apply the
      // profile fields carried from registration — best-effort, so a failure
      // never blocks entry (user can fix in profile), matching legacy behavior.
      //
      // These go to the PROFILE, not to auth_user. `username` is not a public
      // handle: registration sets it to the full email address, so writing the
      // chosen handle there left it invisible (the profile kept showing
      // @user<id>) and put it outside the uniqueness check that
      // PATCH /users/me/profile/ applies. display_name/handle are the fields
      // the public identity actually reads.
      //
      // The name and the handle are sent SEPARATELY: one combined PATCH meant
      // a rejected handle (taken, or invalid) silently dropped the display
      // name too, leaving the new account as "user_<id>" (QA-004). A failure
      // still never blocks entry, but the user is told where to fix it.
      if (pendingProfile?.firstName) {
        try {
          await updateIdentity.mutateAsync({ display_name: pendingProfile.firstName })
        } catch (patchErr) {
          // Surface the server's reason (e.g. a length limit) when it gives one.
          const reason = displayNameError(patchErr)
          toast({
            message: reason
              ? `We couldn't save your name: ${reason} You can change it in Settings.`
              : "We couldn't save your name — you can change it in Settings.",
            variant: 'error',
          })
        }
      }
      if (pendingProfile?.handle) {
        try {
          await updateIdentity.mutateAsync({ handle: pendingProfile.handle })
        } catch {
          toast({ message: "We couldn't set your handle — you can change it in Settings.", variant: 'error' })
        }
      }
      clearStashedIdentity()
      trackVerify('verify_succeeded')
      // Back to where the account was asked for (onboarding skipped), else
      // the new user goes to the optional onboarding screen.
      navigate(returnTo ?? '/flow', { replace: true })
    } catch (err) {
      const { message, status } = parseAuthError(err, 'Sign-in failed. Please try again.')
      // Analytics gets a CATEGORY, never the raw message (which could echo the
      // email back from a field error) — per guide §12/§14.
      const reason =
        status === 429 ? 'too_many'
        : /already verified/i.test(message) ? 'already_verified'
        : /expired/i.test(message) ? 'expired'
        : 'incorrect'
      trackVerify('verify_failed', { reason })
      if (status === 429) {
        // Two different 429s: the per-code attempt lockout ("Request a new
        // code") needs a fresh code; a rate limit (throttle) only needs time.
        if (/new code/i.test(message)) { setLocked(true); setError('Too many attempts. Request a new code below.') }
        else setError('Too many attempts. Wait a few minutes and try again.')
      }
      else if (reason === 'already_verified') {
        navigate(returnTo ? `/login?returnTo=${encodeURIComponent(returnTo)}` : '/login', { replace: true })
        return
      }
      else setError(message)
      setCode('')
    } finally {
      submitting.current = false
    }
  }

  const onResend = () => {
    if (cooldown > 0) {
      trackVerify('resend_throttled')
      return
    }
    trackVerify('resend_clicked')
    resend.mutate(email, {
      onSuccess: () => { setCooldown(COOLDOWN_SECONDS); setLocked(false); setError(null) },
      onError: (err) => {
        const { status } = parseAuthError(err)
        if (status === 429) { setCooldown(COOLDOWN_SECONDS); setError('A few codes already sent — give it a couple of minutes.') }
        else setCooldown(COOLDOWN_SECONDS)
      },
    })
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8F6F6] px-4">
      <Seo title="Verify your email · JokesFor" description="Enter the code we emailed you." canonicalPath="/verify-email" />
      <div className="w-full max-w-md bg-white rounded-[32px] shadow-lg border border-[#E9E8E7] p-6 sm:p-8">
        <button onClick={() => navigate('/register')} className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground mb-2">← Back</button>
        <h1 className="text-2xl font-bold text-foreground" style={{ fontFamily: 'var(--font-display)' }}>Check your email</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {sendFailed ? "We couldn't send your code — tap Resend below. " : 'We sent a 6-digit code to '}
          <span className="font-medium text-foreground">{email}</span>
        </p>

        <div className="mt-6">
          <OtpInput value={code} onChange={setCode} onComplete={submit} disabled={locked || verify.isPending} invalid={!!error} describedById="otp-error" />
        </div>

        <div id="otp-error" aria-live="polite" className="mt-3 min-h-5 text-center text-sm text-destructive">
          {error}
        </div>

        <Button variant="pill" size="xl" className="w-full mt-2" disabled={locked || verify.isPending || code.length !== 6} aria-busy={verify.isPending || undefined} onClick={() => submit(code)}>
          {verify.isPending ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Verifying…
            </>
          ) : 'Verify'}
        </Button>

        <div className="mt-6 text-center text-sm text-muted-foreground">
          Didn't get it?{' '}
          <button
            onClick={onResend}
            disabled={cooldown > 0}
            className="inline-flex min-h-11 items-center font-medium text-primary disabled:text-muted-foreground disabled:cursor-not-allowed"
          >
            Resend code{cooldown > 0 ? ` (${cooldown}s)` : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
