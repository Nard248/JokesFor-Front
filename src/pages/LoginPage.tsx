import { useId, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router'
import { ArrowRight, Loader2, Bookmark } from 'lucide-react'
import type { AxiosError } from 'axios'
import { useLogin } from '@/features/auth'
import { getGoogleAuthUrl, clearSignupDob } from '@/features/auth/google-oauth'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { Seo } from '@/lib/seo'
import { safeReturnTo } from '@/lib/safeReturnTo'

/**
 * LoginPage — split-canvas redesign per
 * Docs/JokesFor/parts/flow-screens.jsx::LoginScreen.
 *
 * Left: gradient brand panel with "today's joke" preview card embedded.
 * Right: sign-in form with a short "what an account keeps" note below.
 *
 * Copy is neutral: QR visitors and returning-from-a-gate visitors land here
 * without an account history, so no "welcome back" or streak framing.
 *
 * On success: navigate to returnTo when it is a safe local path (see
 * safeReturnTo, decision D-06) OR /flow-canvas (the post-auth home). A
 * returning user is not sent to the /flow onboarding screen.
 */

interface ApiError {
  non_field_errors?: string[]
  email?: string[]
  password?: string[]
  detail?: string
}

/**
 * dj-rest-auth answers both a wrong password and an unverified account with
 * this one generic string (on purpose: no account-existence oracle). Show it
 * in plain language with the recovery action instead of verbatim.
 */
const BAD_CREDENTIALS = /unable to log in with provided credentials/i
const BAD_CREDENTIALS_ERROR = 'bad-credentials'

/**
 * A 429 from login: the per-account (per-email) login throttle or the per-IP
 * limit (decision D-15). Shown in plain language with the recovery action.
 */
const THROTTLED_ERROR = 'throttled'

/**
 * The per-account throttle window is an hour, so "a few minutes" sent people
 * back into a lock that every retry extends. Read the real wait from
 * Retry-After (or DRF's "Expected available in N seconds").
 */
function retryAfterSeconds(headers: unknown, data: unknown): number | null {
  const header = (headers as Record<string, unknown> | undefined)?.['retry-after']
  const fromHeader = Number(header)
  if (Number.isFinite(fromHeader) && fromHeader > 0) return fromHeader
  const detail = (data as { detail?: unknown } | undefined)?.detail
  const match = typeof detail === 'string' ? /(\d+)\s*seconds?/.exec(detail) : null
  return match ? Number(match[1]) : null
}

function waitPhrase(seconds: number | null): string {
  if (seconds === null) return 'later'
  const minutes = Math.ceil(seconds / 60)
  if (minutes <= 1) return 'in a minute'
  if (minutes < 50) return `in about ${minutes} minutes`
  return 'in about an hour'
}

/** allauth's "E-mail is not verified." — shown with the way to finish sign-up. */
const UNVERIFIED = /not verified/i
const UNVERIFIED_ERROR = 'unverified'

/** Where a signed-in user lands when there is no safe returnTo. */
const POST_LOGIN_HOME = '/flow-canvas'

interface FieldErrors {
  email?: string
  password?: string
}

export function LoginPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { isMobile } = useBreakpoint()
  const safeReturn = safeReturnTo(searchParams.get('returnTo'))
  const returnTo = safeReturn ?? POST_LOGIN_HOME
  const registerHref = safeReturn ? `/register?returnTo=${encodeURIComponent(safeReturn)}` : '/register'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  // Seconds until the throttle lifts (Retry-After), when the server says.
  const [retryAfter, setRetryAfter] = useState<number | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})

  const emailId = useId()
  const passwordId = useId()
  const formErrorId = useId()
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  const loginMutation = useLogin()

  const showFieldErrors = (next: FieldErrors) => {
    setFieldErrors(next)
    // Move focus to the first invalid field so keyboard and screen-reader
    // users land on what needs fixing instead of on <body>.
    if (next.email) emailRef.current?.focus()
    else if (next.password) passwordRef.current?.focus()
  }

  const handleGoogleSignIn = () => {
    setError(null)
    // Login path sends NO date_of_birth. Clear any DOB a prior signup attempt
    // may have stashed so it can't leak onto this sign-in.
    clearSignupDob()
    try {
      window.location.href = getGoogleAuthUrl(returnTo)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in unavailable.')
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const missing: FieldErrors = {}
    if (!email.trim()) missing.email = 'Enter your email address.'
    if (!password) missing.password = 'Enter your password.'
    if (missing.email || missing.password) {
      showFieldErrors(missing)
      return
    }
    setFieldErrors({})

    loginMutation.mutate(
      { email, password },
      {
        onSuccess: () => navigate(returnTo, { replace: true }),
        onError: (err) => {
          const axiosError = err as AxiosError<ApiError>
          const data = axiosError.response?.data
          if (axiosError.response?.status === 429) {
            setRetryAfter(retryAfterSeconds(axiosError.response.headers, data))
            setError(THROTTLED_ERROR)
          } else if (data?.non_field_errors) {
            const message = data.non_field_errors[0]
            if (BAD_CREDENTIALS.test(message)) {
              setError(BAD_CREDENTIALS_ERROR)
              passwordRef.current?.focus()
            } else if (UNVERIFIED.test(message)) {
              setError(UNVERIFIED_ERROR)
            } else {
              setError(message)
            }
          } else if (data?.email || data?.password)
            showFieldErrors({ email: data.email?.[0], password: data.password?.[0] })
          else if (data?.detail) setError(data.detail)
          else if (!axiosError.response) setError("We couldn't reach JokesFor. Check your connection and try again.")
          else setError('Something went wrong while signing in. Try again in a moment.')
        },
      },
    )
  }

  return (
    <div
      className="page-enter"
      style={{
        minHeight: '100vh',
        display: 'grid',
        // Mobile: single column (the brand canvas is hidden — see below).
        gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1fr) minmax(0, 1.05fr)',
        background: '#FBFAF7',
      }}
    >
      <Seo
        title="Sign in · JokesFor"
        description="Sign in to JokesFor to save jokes, follow creators and write your own."
        canonicalPath="/login"
      />
      {/* ── Left: brand canvas — hidden on mobile so the form is full-width ── */}
      {!isMobile && <BrandPanel />}

      {/* ── Right: sign-in form ──────────────────────────────── */}
      <div
        style={{
          padding: 'clamp(48px, 6vw, 72px) clamp(32px, 6vw, 88px)',
          display: 'flex',
          flexDirection: 'column',
          // flex-start on mobile avoids the tall-content clipping that
          // center causes when the form exceeds the viewport height.
          justifyContent: isMobile ? 'flex-start' : 'center',
        }}
      >
        <h1
          style={{
            margin: 0,
            fontFamily: 'var(--font-display)',
            fontWeight: 900,
            fontSize: 'clamp(2rem, 4vw, 3rem)',
            letterSpacing: '-0.02em',
            color: '#1A1A1A',
            lineHeight: 1.05,
          }}
        >
          Sign in to JokesFor
        </h1>
        <p style={{ marginTop: 8, fontSize: 18, color: '#52525B' }}>
          Save jokes, follow creators and write your own.
        </p>

        {error && (
          <div
            id={formErrorId}
            role="alert"
            style={{
              marginTop: 24,
              padding: 14,
              borderRadius: 12,
              background: 'rgba(214, 67, 43, 0.08)',
              border: '1px solid rgba(214, 67, 43, 0.2)',
              color: '#A02B16',
              fontSize: 14,
            }}
          >
            {error === BAD_CREDENTIALS_ERROR ? (
              <>
                That email and password don't match. Try again or{' '}
                <Link to="/forgot-password" style={{ color: '#A02B16', fontWeight: 700, textDecoration: 'underline' }}>
                  reset your password
                </Link>
                .
              </>
            ) : error === THROTTLED_ERROR ? (
              <>
                {/* A reset does not lift the lock (it is per account, by the
                    hour), so the reset link is offered for a forgotten
                    password, not as a way round the wait. */}
                Too many sign-in attempts for this account. Try again {waitPhrase(retryAfter)}. Forgot your password?{' '}
                <Link to="/forgot-password" style={{ color: '#A02B16', fontWeight: 700, textDecoration: 'underline' }}>
                  Reset it
                </Link>
                {' '}now and sign in with the new one when the wait is over.
              </>
            ) : error === UNVERIFIED_ERROR ? (
              <>
                Your email isn't verified yet. Enter the code we emailed you, or ask for a new one:{' '}
                <Link
                  to={`/verify-email?email=${encodeURIComponent(email.trim())}`}
                  style={{ color: '#A02B16', fontWeight: 700, textDecoration: 'underline' }}
                >
                  verify your email
                </Link>
                .
              </>
            ) : (
              error
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ marginTop: 36, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loginMutation.isPending}
            style={{
              height: 52,
              borderRadius: 9999,
              border: '1px solid #E9E8E7',
              background: '#fff',
              color: '#1A1A1A',
              fontFamily: 'var(--font-sans)',
              fontWeight: 600,
              fontSize: 14,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
            }}
          >
            <GoogleIcon /> Continue with Google
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              color: '#6B7280',
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              letterSpacing: '0.22em',
            }}
          >
            <div style={{ flex: 1, height: 1, background: '#E9E8E7' }} />
            OR
            <div style={{ flex: 1, height: 1, background: '#E9E8E7' }} />
          </div>

          <FormField label="Email" htmlFor={emailId} error={fieldErrors.email}>
            <FlowInput
              id={emailId}
              inputRef={emailRef}
              value={email}
              onChange={(v) => {
                setEmail(v)
                if (fieldErrors.email) setFieldErrors((f) => ({ ...f, email: undefined }))
              }}
              placeholder="you@studio.com"
              type="email"
              autoComplete="email"
              autoFocus
              error={fieldErrors.email}
              describedBy={error ? formErrorId : undefined}
            />
          </FormField>

          <FormField
            label="Password"
            htmlFor={passwordId}
            error={fieldErrors.password}
            extra={
              <Link
                to="/forgot-password"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: '#6A1CF6',
                  letterSpacing: '0.18em',
                  textTransform: 'uppercase',
                  textDecoration: 'none',
                }}
              >
                Forgot password?
              </Link>
            }
          >
            <FlowInput
              id={passwordId}
              inputRef={passwordRef}
              value={password}
              onChange={(v) => {
                setPassword(v)
                if (fieldErrors.password) setFieldErrors((f) => ({ ...f, password: undefined }))
              }}
              placeholder="•••••••••"
              type="password"
              autoComplete="current-password"
              error={fieldErrors.password}
              describedBy={error ? formErrorId : undefined}
            />
          </FormField>

          <button
            type="submit"
            className="btn-flow-primary"
            style={{ height: 52, marginTop: 8 }}
            disabled={loginMutation.isPending}
          >
            {loginMutation.isPending ? (
              <>
                <Loader2 size={16} className="login-spin" /> Signing in…
              </>
            ) : (
              <>
                Sign in <ArrowRight size={16} />
              </>
            )}
          </button>

          <p style={{ textAlign: 'center', fontSize: 14, color: '#52525B', margin: '4px 0 0' }}>
            New here?{' '}
            <Link to={registerHref} style={{ color: '#6A1CF6', fontWeight: 700, textDecoration: 'none' }}>
              Create an account →
            </Link>
          </p>
        </form>

        {/* What an account keeps */}
        <div
          style={{
            marginTop: 48,
            padding: 18,
            background: '#FBFAF7',
            border: '1px solid #E9E8E7',
            borderRadius: 14,
            display: 'flex',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: '#CAFD00',
              color: '#3A4A00',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Bookmark size={18} aria-hidden="true" />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 14 }}>
              Your jokes, on every device.
            </div>
            <div style={{ fontSize: 12, color: '#6B7280', marginTop: 2 }}>
              Saved jokes, follows and drafts stay with your account.
            </div>
          </div>
        </div>
      </div>

      <LoginStyles />
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Left brand panel
// ──────────────────────────────────────────────────────────────────────────

function BrandPanel() {
  return (
    <div
      style={{
        background: 'linear-gradient(180deg, #5D00E4 0%, #6A1CF6 60%, #7B30FF 100%)',
        color: '#fff',
        padding: 'clamp(36px, 5vw, 56px)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'relative',
        overflow: 'hidden',
        minHeight: '100vh',
      }}
    >
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(circle at 20% 80%, rgba(202, 253, 0, 0.18), transparent 50%)',
          pointerEvents: 'none',
        }}
      />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12 }}>
        <img src="/Logos/appicon_white.svg" alt="" style={{ width: 44, height: 44, borderRadius: 11 }} />
        <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 22, letterSpacing: '-0.01em' }}>
          JokesFor
        </span>
      </div>
      <div style={{ position: 'relative' }}>
        <span
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            color: 'rgba(255, 255, 255, 0.7)',
          }}
        >
          Today's joke · Volume I
        </span>
        {/* Display tagline, not a heading: the form's "Sign in to JokesFor" is
            the page h1 (the brand pane is hidden on phones). */}
        <p
          style={{
            color: '#fff',
            fontFamily: 'var(--font-display)',
            fontWeight: 900,
            fontSize: 'clamp(3rem, 6vw, 4.5rem)',
            margin: '18px 0 0',
            lineHeight: 0.98,
            letterSpacing: '-0.02em',
          }}
        >
          Find the right joke.{' '}
          <em className="wink" style={{ color: '#CAFD00' }}>
            For any moment.
          </em>
        </p>

        {/* Embedded JOTD preview */}
        <div
          style={{
            marginTop: 36,
            padding: 24,
            background: 'rgba(255, 255, 255, 0.08)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: 18,
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            maxWidth: 480,
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              color: 'rgba(202, 253, 0, 0.9)',
            }}
          >
            Setup
          </span>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 20,
              marginTop: 6,
              color: 'rgba(255, 255, 255, 0.9)',
            }}
          >
            Why don't scientists trust atoms anymore?
          </div>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              color: 'rgba(202, 253, 0, 0.9)',
              marginTop: 18,
              display: 'block',
            }}
          >
            Punchline
          </span>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 900,
              fontSize: 'clamp(1.75rem, 3vw, 2rem)',
              marginTop: 6,
              color: '#fff',
              letterSpacing: '-0.02em',
              lineHeight: 1.05,
            }}
          >
            Because they make up{' '}
            <em className="wink" style={{ color: '#CAFD00' }}>
              everything.
            </em>
          </div>
        </div>
      </div>
      <div
        style={{
          position: 'relative',
          display: 'flex',
          gap: 24,
          fontSize: 12,
          color: 'rgba(255, 255, 255, 0.6)',
          fontFamily: 'var(--font-mono)',
          letterSpacing: '0.18em',
          textTransform: 'uppercase',
          flexWrap: 'wrap',
        }}
      >
        <span>Nine formats</span>
        <span aria-hidden="true">·</span>
        <span>A new joke every day</span>
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Atoms (kept local to avoid coupling Login/Register)
// ──────────────────────────────────────────────────────────────────────────

function FormField({
  label,
  htmlFor,
  error,
  extra,
  children,
}: {
  label: string
  /** id of the input this label names (from useId) — gives the field an accessible name. */
  htmlFor: string
  /** Field-level error, rendered under the input with id `${htmlFor}-error`. */
  error?: string
  extra?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <label
          htmlFor={htmlFor}
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 13,
            color: '#1A1A1A',
            display: 'block',
            marginBottom: 8,
          }}
        >
          {label}
        </label>
        {extra}
      </div>
      {children}
      {error && (
        <p id={`${htmlFor}-error`} role="alert" style={{ margin: '6px 0 0', fontSize: 13, color: '#A02B16' }}>
          {error}
        </p>
      )}
    </div>
  )
}

interface FlowInputProps {
  id: string
  inputRef?: React.Ref<HTMLInputElement>
  /** When set, the input is marked invalid and described by its `${id}-error` message. */
  error?: string
  /** Extra element id that describes the input (e.g. the form-level error). */
  describedBy?: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  type?: string
  autoComplete?: string
  autoFocus?: boolean
}

function FlowInput({
  id,
  inputRef,
  error,
  describedBy,
  value,
  onChange,
  placeholder,
  type = 'text',
  autoComplete,
  autoFocus,
}: FlowInputProps) {
  const describedByIds = [error ? `${id}-error` : null, describedBy].filter(Boolean).join(' ')
  return (
    <input
      id={id}
      ref={inputRef}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedByIds || undefined}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      type={type}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      className="flow-input"
    />
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

function LoginStyles() {
  return (
    <style>{`
      .flow-input {
        height: 48px; width: 100%;
        padding: 0 16px; border-radius: 12px;
        border: 1px solid #E9E8E7; background: #fff;
        font-family: var(--font-sans); font-size: 15px; color: #1A1A1A;
        outline: none; transition: box-shadow 0.12s ease, border-color 0.12s ease;
      }
      .flow-input:focus { border-color: #6A1CF6; box-shadow: 0 0 0 4px #F2E9FF; }
      .flow-input[aria-invalid="true"] { border-color: #A02B16; }
      .btn-flow-primary {
        height: 48px; padding: 0 24px; border: 0; border-radius: 9999px;
        font-family: var(--font-sans); font-weight: 700; font-size: 15px;
        background: #6A1CF6; color: #fff; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center; gap: 8px;
        transition: background 0.12s ease, transform 0.12s ease;
      }
      .btn-flow-primary:hover { background: #5D00E4; }
      .btn-flow-primary:disabled { opacity: 0.5; cursor: not-allowed; }
      .login-spin { animation: login-spin 1s linear infinite; }
      @keyframes login-spin { to { transform: rotate(360deg); } }
    `}</style>
  )
}
