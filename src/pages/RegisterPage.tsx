import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { useNavigate, useLocation, Link } from 'react-router'
import { ArrowLeft, ArrowRight, Eye, EyeOff } from 'lucide-react'
import type { AxiosError } from 'axios'
import { useRegister } from '@/features/auth'
import { useUpdateIdentity } from '@/features/profile'
import { getGoogleAuthUrl, stashSignupDob } from '@/features/auth/google-oauth'
import { isAtLeast13 } from '@/features/consent/age'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { useToast } from '@/components/ui/toast'
import { Seo } from '@/lib/seo'

/**
 * RegisterPage — 2-step create-account, redesigned per
 * Docs/JokesFor/parts/flow-screens.jsx::RegisterScreen.
 *
 * Step 1 (functional):  first name, handle, email, date of birth, password.
 * Step 2 (optional, not yet stored): pronouns and "where you'll tell jokes".
 *   The backend's /auth/registration/ accepts only email + password + DOB;
 *   display name and handle are saved on the profile after sign-up. Pronouns
 *   and venue have no backend fields yet, so the copy promises nothing about
 *   them; whether to drop the step is an open product decision (H3). The old
 *   "daily joke at 9:00 AM" push checkbox was removed: the web app sends no
 *   push and the value was never sent (UXR-015).
 *
 * Right pane: what a reader gets (search, read, share, write).
 *
 * On finish: register → patch user → navigate /flow (onboarding).
 */

interface RegistrationApiError {
  non_field_errors?: string[]
  email?: string[]
  password1?: string[]
  password2?: string[]
  date_of_birth?: string[]
  detail?: string
}

const PRONOUN_OPTIONS = [
  { id: 'he/him', label: 'he/him' },
  { id: 'she/her', label: 'she/her' },
  { id: 'they/them', label: 'they/them' },
] as const

const VENUE_OPTIONS = [
  { id: 'office', icon: '💼', label: 'Office / Slack' },
  { id: 'irl', icon: '🍻', label: 'Friends / IRL' },
  { id: 'group_chat', icon: '📲', label: 'Group chats' },
  { id: 'stage', icon: '🎤', label: 'On stage' },
] as const

type PronounId = typeof PRONOUN_OPTIONS[number]['id']
type VenueId = typeof VENUE_OPTIONS[number]['id']

// Today (ISO 'YYYY-MM-DD') — caps the DOB picker to discourage future dates.
const TODAY_ISO = new Date().toISOString().slice(0, 10)

// Same COPPA copy the backend/email path returns for an under-13 rejection.
const UNDER_13_MSG = 'You must be at least 13 years old to use Jokes For.'

// Step-1 fields in DOM order: the first invalid one receives focus on submit.
type FieldKey = 'firstName' | 'handle' | 'email' | 'dob' | 'password'
type FieldErrors = Partial<Record<FieldKey, string>>
const FIELD_ORDER: FieldKey[] = ['firstName', 'handle', 'email', 'dob', 'password']
type FocusTarget = FieldKey | 'alert' | 'heading'

// Handles follow the server rule (jokes/identity.py: normalize_handle +
// HANDLE_RE): trim, drop leading '@', lower-case, then 3–30 of [a-z0-9_].
// Checking it here stops an invalid handle (e.g. Armenian letters) from being
// rejected after sign-up, which used to drop the display name with it.
const HANDLE_RE = /^[a-z0-9_]{3,30}$/
const HANDLE_HINT = 'Use 3–30 letters a–z, numbers or _.'
function normalizeHandle(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase()
}

// Full-page redirect (Google OAuth). Kept outside the component so the React
// compiler's immutability rule does not treat it as a render-time mutation.
function redirectTo(url: string) {
  window.location.href = url
}

// Local calendar date (YYYY-MM-DD). The future-DOB check is a typo guard only;
// the age gate itself (>= 13) stays server-side and in isAtLeast13().
function localTodayIso(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function RegisterPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { isMobile } = useBreakpoint()
  const registerMutation = useRegister()
  const updateIdentity = useUpdateIdentity()
  const { toast } = useToast()

  // A new user routed here from the login page's Google button lands with a
  // notice (they must sign up DOB-first — the spent code can't be reused).
  const routedNotice =
    (location.state as { notice?: string } | null)?.notice ?? null

  // Step 1 fields
  const [firstName, setFirstName] = useState('')
  const [handle, setHandle] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [dob, setDob] = useState('')
  // Per-field errors, rendered under each input and linked with
  // aria-describedby + aria-invalid (the DOB/age-gate message lives here too).
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  // Step 1 is re-mounted when the user comes back from step 2 (Back, or a
  // server error): only the very first visit autofocuses First name.
  const [returnedToStep1, setReturnedToStep1] = useState(false)

  const uid = useId()
  const ids: Record<FieldKey, string> = {
    firstName: `${uid}-first-name`,
    handle: `${uid}-handle`,
    email: `${uid}-email`,
    dob: `${uid}-dob`,
    password: `${uid}-password`,
  }

  // Focus is applied after the render that shows the target (e.g. the step-1
  // form re-mounting after a server error on step 2).
  const pendingFocus = useRef<FocusTarget | null>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  // Step changes move focus to the step's heading so screen-reader users hear
  // that the next step appeared (A11Y-013).
  const headingRef = useRef<HTMLHeadingElement>(null)

  // Step 2 fields (optional; not sent yet — see the header comment)
  const [pronouns, setPronouns] = useState<PronounId | null>(null)
  const [venue, setVenue] = useState<VenueId | null>(null)

  const [step, setStep] = useState<1 | 2>(1)
  // Summary alert for errors that belong to no single field.
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    const el =
      target === 'alert' ? alertRef.current
      : target === 'heading' ? headingRef.current
      : document.getElementById(ids[target])
    if (!el) return
    el.focus({ preventScroll: true })
    // jsdom has no scrollIntoView; real browsers centre the target so a phone
    // keyboard or the sticky top of the page never hides it.
    el.scrollIntoView?.({ block: 'center' })
  })

  const values: Record<FieldKey, string> = { firstName, handle, email, dob, password }

  const validateField = (key: FieldKey, value: string): string | undefined => {
    switch (key) {
      case 'firstName':
        return value.trim() ? undefined : 'Enter your first name.'
      case 'email':
        if (!value.trim()) return 'Enter your email address.'
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
          ? undefined
          : 'Enter a valid email address, like you@example.com.'
      case 'handle': {
        // Optional: an empty handle keeps the default @user<id>.
        const normalized = normalizeHandle(value)
        return !normalized || HANDLE_RE.test(normalized) ? undefined : HANDLE_HINT
      }
      case 'password':
        return value.length >= 8 ? undefined : 'Password must be at least 8 characters.'
      case 'dob':
        if (!value) return 'Enter your date of birth.'
        return value > localTodayIso() ? "Date of birth can't be in the future." : undefined
      default:
        return undefined
    }
  }

  const setFieldValue = (key: FieldKey, setter: (v: string) => void) => (v: string) => {
    setter(v)
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  // Validate on blur, but only once there is something to judge: tabbing
  // through empty fields should not paint the form red.
  const blurField = (key: FieldKey) => () => {
    const value = values[key]
    if (!value) return
    setFieldErrors((prev) => ({ ...prev, [key]: validateField(key, value) }))
  }

  const showFieldErrors = (errs: FieldErrors): boolean => {
    const first = FIELD_ORDER.find((k) => errs[k])
    if (!first) return false
    setFieldErrors(errs)
    setError(null)
    pendingFocus.current = first
    return true
  }

  const handleNextFromStep1 = (e: FormEvent) => {
    e.preventDefault()
    const errs: FieldErrors = {}
    for (const key of FIELD_ORDER) {
      const msg = validateField(key, values[key])
      if (msg) errs[key] = msg
    }
    if (showFieldErrors(errs)) return
    setFieldErrors({})
    setError(null)
    pendingFocus.current = 'heading'
    setStep(2)
  }

  const handleGoogleSignUp = () => {
    setError(null)
    // Google auth codes are single-use, so we must collect + validate DOB
    // BEFORE the OAuth redirect (same >=13 rule as the email path) and carry it
    // through sessionStorage — never a dob_required round-trip on a spent code.
    if (!dob) {
      showFieldErrors({ dob: 'Enter your date of birth first to continue with Google.' })
      return
    }
    if (!isAtLeast13(dob)) {
      showFieldErrors({ dob: UNDER_13_MSG })
      return
    }
    try {
      stashSignupDob(dob)
      redirectTo(getGoogleAuthUrl('/flow'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in unavailable.')
      pendingFocus.current = 'alert'
    }
  }

  const backToStep1 = () => {
    setReturnedToStep1(true)
    setStep(1)
  }

  const handleBack = () => {
    pendingFocus.current = 'heading'
    backToStep1()
  }

  const handleFinish = () => {
    setError(null)
    setFieldErrors({})
    registerMutation.mutate(
      { email, password1: password, password2: password, date_of_birth: dob },
      {
        onSuccess: (data) => {
          // Public identity from step 1 — applied via updateIdentity once a session
          // exists (it needs auth). Computed up front so both modes use them.
          const cleanHandle = normalizeHandle(handle)
          const trimmedFirst = firstName.trim()

          // Gated mode (EMAIL_VERIFICATION_REQUIRED on): no session yet — the
          // backend sent a code. Route to verification carrying the email (in the
          // query, refresh-safe) plus the profile fields (nav state, best-effort)
          // so they're applied after the code is confirmed — not silently dropped.
          // While the flag is off this branch never fires (tokens are returned).
          if (!('access' in data)) {
            navigate(`/verify-email?email=${encodeURIComponent(data.email)}`, {
              replace: true,
              state: { firstName: trimmedFirst, handle: cleanHandle },
            })
            return
          }
          // Legacy mode (logged in): set the profile's display name and
          // handle — separately, so a rejected handle (e.g. already taken)
          // never drops the name with it (QA-004). A failure never blocks
          // entry; the user is told where to fix it.
          // Profile fields, not auth_user: `username` is set to the full email
          // at registration and is not the public handle (see VerifyEmailPage).
          void (async () => {
            if (trimmedFirst) {
              try {
                await updateIdentity.mutateAsync({ display_name: trimmedFirst })
              } catch {
                toast({ message: "We couldn't save your name — you can change it in Settings.", variant: 'error' })
              }
            }
            if (cleanHandle) {
              try {
                await updateIdentity.mutateAsync({ handle: cleanHandle })
              } catch {
                toast({ message: "We couldn't set your handle — you can change it in Settings.", variant: 'error' })
              }
            }
            navigate('/flow', { replace: true })
          })()
        },
        onError: (err) => {
          const axiosError = err as AxiosError<RegistrationApiError>
          const data = axiosError.response?.data
          // 502: the account was created but the verification email failed to
          // send. It's recoverable via Resend — route to the code screen with a
          // send-failed hint (the registered email is the form's `email`).
          if (axiosError.response?.status === 502) {
            navigate(`/verify-email?email=${encodeURIComponent(email)}&sendFailed=1`, { replace: true })
            return
          }
          // Send the user back to the fields so they can fix them. A
          // field-level error (duplicate email, weak password, under-13 DOB)
          // is shown under its field, which receives focus; anything else
          // goes to the summary alert, which is focused instead.
          // The under-13 block never navigates.
          backToStep1()
          const serverErrs: FieldErrors = {}
          if (data?.date_of_birth) serverErrs.dob = data.date_of_birth[0]
          if (data?.email) serverErrs.email = data.email[0]
          const pwErr = data?.password1 ?? data?.password2
          if (pwErr) serverErrs.password = pwErr[0]
          if (showFieldErrors(serverErrs)) return
          setError(data?.non_field_errors?.[0] ?? data?.detail ?? 'Unable to create account. Please try again.')
          pendingFocus.current = 'alert'
        },
      },
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: '#FBFAF7', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1.1fr) minmax(0, 1fr)' }}>
      {/* A specific page title (A11Y-014), like /login. */}
      <Seo
        title="Create your account · JokesFor"
        description="Create a free JokesFor account to save jokes, follow creators and write your own."
        canonicalPath="/register"
      />
      {/* ── Left: form pane ────────────────────────────────────── */}
      <div style={{ padding: 'clamp(48px, 6vw, 72px) clamp(32px, 6vw, 88px)', display: 'flex', flexDirection: 'column', justifyContent: isMobile ? 'flex-start' : 'center', minHeight: '100vh' }}>
        <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: '#1A1A1A' }}>
          <img src="/Logos/appicon_purple.svg" alt="" style={{ width: 36, height: 36, borderRadius: 9 }} />
          <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 22, letterSpacing: '-0.01em' }}>
            JokesFor
          </span>
        </Link>

        <span className="eyebrow-mono" style={{ marginTop: 36, display: 'block' }}>
          Create account · Step {step} of 2
        </span>
        <h1
          ref={headingRef}
          tabIndex={-1}
          style={{
            marginTop: 8,
            fontFamily: 'var(--font-display)',
            fontWeight: 900,
            fontSize: 'clamp(2rem, 4vw, 3rem)',
            letterSpacing: '-0.02em',
            color: '#1A1A1A',
            lineHeight: 1.05,
          }}
        >
          {step === 1 ? (
            <>
              Build a <em className="wink">funny</em> account.
            </>
          ) : (
            <>
              A few things, <em className="wink">then jokes.</em>
            </>
          )}
        </h1>
        <p style={{ marginTop: 8, fontSize: 18, color: '#52525B' }}>
          {step === 1 ? 'Create your account — it takes a minute.' : 'Both questions are optional.'}
        </p>

        {/* Progress */}
        <div style={{ marginTop: 32, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div style={{ height: 4, borderRadius: 2, background: step >= 1 ? '#6A1CF6' : '#E9E8E7' }} />
          <div style={{ height: 4, borderRadius: 2, background: step >= 2 ? '#6A1CF6' : '#E9E8E7' }} />
        </div>

        {routedNotice && !error && (
          <div
            role="status"
            style={{
              marginTop: 24,
              padding: 14,
              borderRadius: 12,
              background: '#F2E9FF',
              border: '1px solid rgba(106, 28, 246, 0.25)',
              color: '#5D00E4',
              fontSize: 14,
            }}
          >
            {routedNotice}
          </div>
        )}

        {error && (
          <div
            ref={alertRef}
            role="alert"
            tabIndex={-1}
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
            {error}
          </div>
        )}

        {step === 1 ? (
          // noValidate: our inline, field-linked messages replace the native
          // bubbles (iOS Safari shows none, so a future DOB failed silently).
          <form noValidate onSubmit={handleNextFromStep1} style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Google sign-up shortcut */}
            <button
              type="button"
              onClick={handleGoogleSignUp}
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

            <div style={{ display: 'flex', alignItems: 'center', gap: 14, color: '#6B7280', fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.22em' }}>
              <div style={{ flex: 1, height: 1, background: '#E9E8E7' }} />
              OR
              <div style={{ flex: 1, height: 1, background: '#E9E8E7' }} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 14 }}>
              <FormField label="First name" htmlFor={ids.firstName} error={fieldErrors.firstName}>
                <FlowInput
                  id={ids.firstName}
                  value={firstName}
                  onChange={setFieldValue('firstName', setFirstName)}
                  onBlur={blurField('firstName')}
                  error={fieldErrors.firstName}
                  placeholder="Alex"
                  autoComplete="given-name"
                  autoFocus={!returnedToStep1}
                />
              </FormField>
              <FormField label="Display handle" htmlFor={ids.handle} error={fieldErrors.handle}>
                <FlowInput
                  id={ids.handle}
                  value={handle}
                  onChange={setFieldValue('handle', setHandle)}
                  onBlur={blurField('handle')}
                  error={fieldErrors.handle}
                  placeholder="@alexq"
                  autoComplete="username"
                />
              </FormField>
            </div>
            <FormField label="Email" htmlFor={ids.email} error={fieldErrors.email}>
              <FlowInput
                id={ids.email}
                value={email}
                onChange={setFieldValue('email', setEmail)}
                onBlur={blurField('email')}
                error={fieldErrors.email}
                placeholder="you@studio.com"
                type="email"
                autoComplete="email"
              />
            </FormField>
            <FormField label="Date of birth" htmlFor={ids.dob} error={fieldErrors.dob}>
              <FlowInput
                id={ids.dob}
                name="date_of_birth"
                value={dob}
                onChange={setFieldValue('dob', setDob)}
                onBlur={blurField('dob')}
                error={fieldErrors.dob}
                type="date"
                max={TODAY_ISO}
                autoComplete="bday"
              />
            </FormField>
            <FormField label="Password" htmlFor={ids.password} error={fieldErrors.password}>
              <div style={{ position: 'relative' }}>
                <FlowInput
                  id={ids.password}
                  value={password}
                  onChange={setFieldValue('password', setPassword)}
                  onBlur={blurField('password')}
                  error={fieldErrors.password}
                  placeholder="At least 8 characters"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  // Room for the 44px toggle so typed text never runs under it.
                  style={{ paddingRight: 48 }}
                />
                {/* 44x44 touch target (MOB-005); the icon stays 16px. */}
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  style={{
                    position: 'absolute',
                    right: 2,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    width: 44,
                    height: 44,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                    borderRadius: 10,
                    background: 'none',
                    border: 'none',
                    color: '#52525B',
                    cursor: 'pointer',
                  }}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <PasswordStrength value={password} />
            </FormField>

            <button
              type="submit"
              className="btn-flow-primary"
              style={{ height: 52, marginTop: 12 }}
              // Keep focus in the field on press: its blur validation would
              // otherwise insert an error above this button between pointer
              // down and up, shifting it so the click (and the submit, with its
              // focus-the-first-invalid-field step) never happened.
              onMouseDown={(e) => e.preventDefault()}
            >
              Continue <ArrowRight size={16} />
            </button>
          </form>
        ) : (
          <div style={{ marginTop: 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
            <ChoiceGroup legend="What do we call you in jokes?">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 6 }}>
                {PRONOUN_OPTIONS.map((p) => {
                  const on = pronouns === p.id
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPronouns(p.id)}
                      aria-pressed={on}
                      style={{
                        height: 44,
                        borderRadius: 9999,
                        background: on ? '#6A1CF6' : 'transparent',
                        color: on ? '#fff' : '#1A1A1A',
                        border: on ? 'none' : '1px solid #E9E8E7',
                        fontSize: 13,
                        fontFamily: 'var(--font-sans)',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {p.label}
                    </button>
                  )
                })}
              </div>
            </ChoiceGroup>

            <ChoiceGroup legend="Where will you tell these jokes most?">
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10, marginTop: 6 }}>
                {VENUE_OPTIONS.map((v) => {
                  const on = venue === v.id
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVenue(v.id)}
                      aria-pressed={on}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        background: on ? '#F2E9FF' : '#fff',
                        border: `1px solid ${on ? '#6A1CF6' : '#E9E8E7'}`,
                        color: '#1A1A1A',
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <span style={{ fontSize: 22 }}>{v.icon}</span>
                      <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14 }}>{v.label}</span>
                    </button>
                  )
                })}
              </div>
            </ChoiceGroup>


            <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
              <button type="button" className="btn-flow-ghost" onClick={handleBack} style={{ height: 52 }}>
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={handleFinish}
                disabled={registerMutation.isPending || updateIdentity.isPending}
                className="btn-flow-primary"
                style={{ height: 52, flex: 1 }}
              >
                {registerMutation.isPending || updateIdentity.isPending
                  ? 'Creating…'
                  : 'Create account & start setup'}
                {!(registerMutation.isPending || updateIdentity.isPending) && <ArrowRight size={16} />}
              </button>
            </div>
          </div>
        )}

        {/* A11Y-011 / VIS-009: 14px, secondary text colour, and underlined
            links so they are not told apart by colour alone. */}
        <p style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--color-text-secondary)', marginTop: 18, textAlign: 'center', maxWidth: 480 }}>
          By signing up you agree to our{' '}
          <Link to="/terms" style={{ color: '#6A1CF6', textDecoration: 'underline', textUnderlineOffset: 2 }}>Terms</Link> and{' '}
          <Link to="/privacy" style={{ color: '#6A1CF6', textDecoration: 'underline', textUnderlineOffset: 2 }}>Privacy</Link>. We never sell your data.
        </p>
        <p style={{ textAlign: 'center', fontSize: 14, color: '#52525B', marginTop: 14 }}>
          Already in?{' '}
          <Link to="/login" style={{ color: '#6A1CF6', fontWeight: 700, textDecoration: 'none' }}>
            Sign in →
          </Link>
        </p>
      </div>

      {/* ── Right: Hooked-loop preview pane — hidden on mobile (brand lives in
          the form-pane logo up top), so the form gets the full width. ── */}
      {!isMobile && <RegisterRightPane />}

      {/* Local styles — note: also defined globally by FlowAppShell when on
          /flow-canvas, /explore, /search. Inline here so /register works
          standalone without depending on that shell. */}
      <RegisterStyles />
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Right pane — Hooked loop infographic
// ──────────────────────────────────────────────────────────────────────────

function RegisterRightPane() {
  const stages = [
    { num: 1, eyebrow: 'Search', body: 'Find a joke for the moment — a toast, a class, a group chat.', bg: '#6A1CF6', fg: '#fff' },
    { num: 2, eyebrow: 'Read', body: 'Reveal punchlines, react, and save the ones that land.', bg: '#CAFD00', fg: '#3A4A00' },
    { num: 3, eyebrow: 'Share', body: 'Send a joke to a friend with one link.', bg: '#FFC965', fg: '#5F4200' },
    { num: 4, eyebrow: 'Write', body: 'Post your own jokes and see how readers react.', bg: '#1A1A1A', fg: '#CAFD00' },
  ]

  return (
    <div
      style={{
        background: '#FBFAF7',
        color: '#1A1A1A',
        padding: 'clamp(36px, 4vw, 56px)',
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        position: 'relative',
        overflow: 'hidden',
        borderLeft: '1px solid #E9E8E7',
      }}
    >
      <div
        aria-hidden
        style={{
          position: 'absolute',
          top: -100,
          right: -100,
          width: 360,
          height: 360,
          borderRadius: '50%',
          background: 'radial-gradient(circle, #F2E9FF, transparent 70%)',
        }}
      />
      <span className="eyebrow-mono" style={{ position: 'relative' }}>
        What you're signing up for
      </span>
      <h3
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 800,
          fontSize: 'clamp(1.75rem, 3vw, 2.25rem)',
          letterSpacing: '-0.02em',
          lineHeight: 1.05,
          color: '#1A1A1A',
          position: 'relative',
        }}
      >
        Find it. <em className="wink">Share it.</em>
      </h3>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, position: 'relative', marginTop: 8 }}>
        {stages.map((s) => (
          <div
            key={s.num}
            style={{
              padding: 16,
              background: s.bg,
              color: s.fg,
              borderRadius: 14,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'rgba(255, 255, 255, 0.2)',
                color: s.fg,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'var(--font-display)',
                fontWeight: 900,
                fontSize: 14,
                flexShrink: 0,
              }}
            >
              {s.num}
            </div>
            <div>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 10,
                  letterSpacing: '0.22em',
                  textTransform: 'uppercase',
                }}
              >
                {s.eyebrow}
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                {s.body}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Atoms
// ──────────────────────────────────────────────────────────────────────────

// Each field's error <p> id is derived from its input id, so the input can
// point at it with aria-describedby while the error shows.
const errorIdFor = (inputId: string) => `${inputId}-error`

function FormField({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string
  htmlFor?: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <div>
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
      {children}
      {error && htmlFor && (
        <p id={errorIdFor(htmlFor)} style={{ fontSize: 14, color: '#A02B16', marginTop: 6 }}>
          {error}
        </p>
      )}
    </div>
  )
}

// A step-2 question: a fieldset whose legend names the group of toggle
// buttons, so the question is announced with each option (A11Y-013).
function ChoiceGroup({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
      <legend
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 13,
          color: '#1A1A1A',
          padding: 0,
          marginBottom: 8,
        }}
      >
        {legend}
      </legend>
      {children}
    </fieldset>
  )
}

interface FlowInputProps {
  value: string
  onChange: (v: string) => void
  onBlur?: () => void
  placeholder?: string
  type?: string
  autoComplete?: string
  autoFocus?: boolean
  max?: string
  id: string
  name?: string
  /** When set, the input is aria-invalid and described by its error text. */
  error?: string
  style?: CSSProperties
}

function FlowInput({ value, onChange, onBlur, placeholder, type = 'text', autoComplete, autoFocus, max, id, name, error, style }: FlowInputProps) {
  return (
    <input
      id={id}
      name={name}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      placeholder={placeholder}
      type={type}
      max={max}
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? errorIdFor(id) : undefined}
      className="flow-input"
      style={style}
    />
  )
}

function PasswordStrength({ value }: { value: string }) {
  const score = passwordScore(value)
  const filled = score
  const colors = ['#E9E8E7', '#E9E8E7', '#E9E8E7', '#E9E8E7']
  for (let i = 0; i < filled; i++) colors[i] = '#6A1CF6'
  return (
    <>
      <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
        {colors.map((c, i) => (
          <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, background: c }} />
        ))}
      </div>
      {/* COPY-005: no verdict ("Weak.") until there is a password to judge. */}
      {value && <p style={{ fontSize: 12, color: '#6B7280', marginTop: 6 }}>{strengthLabel(score)}</p>}
    </>
  )
}

function passwordScore(pw: string): number {
  let s = 0
  if (pw.length >= 8) s++
  if (pw.length >= 12) s++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++
  return s
}

function strengthLabel(score: number): string {
  return ['Weak.', 'Could be stronger.', 'Decent.', 'Strong. Could be funnier.', 'Locked tight.'][score] ?? ''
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

function RegisterStyles() {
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
      .flow-input[aria-invalid='true'] { border-color: #A02B16; }
      .btn-flow-primary {
        height: 48px; padding: 0 24px; border: 0; border-radius: 9999px;
        font-family: var(--font-sans); font-weight: 700; font-size: 15px;
        background: #6A1CF6; color: #fff; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center; gap: 8px;
        transition: background 0.12s ease, transform 0.12s ease;
      }
      .btn-flow-primary:hover { background: #5D00E4; }
      .btn-flow-primary:disabled { opacity: 0.5; cursor: not-allowed; }
      .btn-flow-ghost {
        padding: 0 16px; border: 1px solid #E9E8E7; border-radius: 9999px;
        font-family: var(--font-sans); font-weight: 600; font-size: 13px;
        background: transparent; color: #1A1A1A; cursor: pointer;
        display: inline-flex; align-items: center; gap: 6px;
        transition: background 0.12s ease;
      }
      .btn-flow-ghost:hover { background: #F4F2EE; }
    `}</style>
  )
}
