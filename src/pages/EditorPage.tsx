import { useDiscoveryCatalog } from '@/features/discovery/api'
/**
 * EditorPage — the integration hub for content creation.
 *
 * Two modes:
 *  - New mode:      /create/new/:formatSlug   → no draftId yet, creates on first keystroke
 *                   (optional ?theme=<slug> preselects that theme in the new draft)
 *  - Existing mode: /create/:draftId           → loads existing draft, then enters editor
 *
 * Architecture (hook-safe):
 *  EditorPage  → reads params, resolves mode
 *    ├─ ExistingEditor (draftId: number) → useDraft, then renders EditorInner once loaded
 *    └─ NewEditor      (formatSlug)      → renders EditorInner immediately
 *  Both inner editors render EditorInner which unconditionally calls all hooks.
 *  EditorInner is keyed by `draftId ?? formatSlug` so it remounts cleanly on navigation.
 */
import React, { Suspense, useEffect, useRef, useState } from 'react'
import { useParams, useNavigate, useSearchParams, Link, useBlocker } from 'react-router'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { FlowAppShell } from '@/components/FlowAppShell'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast'
import {
  useAutosave,
  saveFailedMessage,
  useFormats,
  useContextTags,
  useTones,
  useCultureTags,
  useAgeRatings,
  useLanguages,
  useDraft,
  useDeleteDraft,
  useSubmitDraft,
  validate,
  toJokePayload,
  editorDraftFromSaved,
  EDITOR_BY_FORMAT,
  FORMAT_SLUGS,
  EditorShell,
  PreviewPane,
  TagPicker,
  AgeRatingRadio,
  SaveIndicator,
  SubmitConfirmModal,
  ChangeFormatModal,
  DeleteDraftModal,
  readThemeParam,
} from '@/features/create'
import type { FormatSlug, EditorDraft } from '@/features/create'
import { track } from '@/features/create/analytics'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { RETIRED_CONTEXT_TAGS, RETIRED_TONES } from '@/lib/taxonomy'
import { Seo } from '@/lib/seo'
import { isClientError } from '@/features/create/queries'

// ── Retired tags (D-09) ──────────────────────────────────────────────────────
// "Puns" is a category only and "Kid-safe" an age rating only, so those tags
// are not offered again; a draft that already holds one still shows it, so it
// can be removed.

function pickable<T extends { slug: string }>(options: T[], retired: readonly string[], selected: string[]): T[] {
  return options.filter((option) => !retired.includes(option.slug) || selected.includes(option.slug))
}

// ── Submit error → plain words ─────────────────────────────────────────────────
// POST /submit/ answers 400 with a per-format field map ({"punchline": [...]})
// when the saved draft is incomplete, or {"detail": ...} for a wrong status.

const SUBMIT_FIELD_MESSAGES: Record<string, string> = {
  text: 'Add your joke text before submitting.',
  setup: 'Add the setup before submitting.',
  punchline: 'Add the punchline before submitting.',
  lines: 'Add your lines before submitting.',
  media: 'Add a file before submitting.',
}

function submitErrorMessage(err: unknown): string {
  const response = (err as { response?: { status?: number; data?: unknown } } | null)?.response
  if (!response) return "Couldn't submit: check your connection and try again."
  const data = response.data
  if (data && typeof data === 'object') {
    for (const key of Object.keys(data)) {
      if (SUBMIT_FIELD_MESSAGES[key]) return SUBMIT_FIELD_MESSAGES[key]
    }
    const detail = (data as { detail?: unknown }).detail
    if (typeof detail === 'string' && detail.trim()) return detail
  }
  return "Couldn't submit your joke. Please try again."
}

// ── Draft label (names the draft in the delete confirmation, UXC-012) ─────────

function draftLabelFor(draft: EditorDraft, formatName: string): string {
  const excerpt = [draft.text, draft.setup, ...(draft.lines ?? []), draft.punchline]
    .map((part) => (part ?? '').replace(/\s+/g, ' ').trim())
    .find(Boolean)
  if (!excerpt) return `Untitled ${formatName.toLowerCase()}`
  return excerpt.length > 60 ? `${excerpt.slice(0, 60).trimEnd()}…` : excerpt
}

// ── EditorInner ───────────────────────────────────────────────────────────────
// All hooks are called unconditionally here.

interface EditorInnerProps {
  draftId: number | null
  formatSlug: FormatSlug
  initial?: EditorDraft
  /** ?theme= slug to preselect in a brand-new draft (see the seed effect). */
  seedTheme?: string | null
}

function EditorInner({ draftId, formatSlug, initial, seedTheme = null }: EditorInnerProps) {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { isMobile } = useBreakpoint()

  // ── Autosave engine ──────────────────────────────────────────────────────────
  const {
    draft,
    dispatch,
    saveState,
    lastSavedAt,
    hasPendingChanges,
    lastError,
    draftId: liveId,
    retry,
    flush,
    getLastError,
  } = useAutosave({
    draftId,
    formatSlug,
    initial,
    // Update the URL WITHOUT a router navigation: a real navigate() here swaps
    // NewEditor→ExistingEditor, remounting this component (keyed by draftId) and
    // discarding in-flight local text typed before the first autosave landed.
    // history.replaceState keeps us mounted; liveId drives delete/submit, and a
    // refresh loads the fully-autosaved draft from /create/:id.
    onCreated: (id) => window.history.replaceState(null, '', `/create/${id}`),
  })

  // ── Taxonomy data ────────────────────────────────────────────────────────────
  const { data: formats = [] } = useFormats()
  const { data: contextTags = [] } = useContextTags()
  const { data: tones = [] } = useTones()
  const { data: cultureTags = [] } = useCultureTags()
  const { data: ageRatings = [] } = useAgeRatings()
  const { data: languages = [] } = useLanguages()
  const { data: discovery } = useDiscoveryCatalog()

  // ── Preselected theme (new drafts only) ─────────────────────────────────────
  // A ?theme= slug stays out of the draft until the theme catalog has loaded
  // AND contains it, then is added once. A stale/hand-edited slug, or a catalog
  // request that is still loading or failed, never reaches the draft — so
  // autosave can't PATCH an unknown slug the Themes picker could not remove.
  const seedAppliedRef = useRef(false)
  useEffect(() => {
    if (draftId !== null || !seedTheme || seedAppliedRef.current) return
    if (!contextTags.some((tag) => tag.slug === seedTheme)) return
    seedAppliedRef.current = true
    if (!draft.themes.includes(seedTheme)) {
      dispatch({ type: 'setTags', field: 'themes', value: [...draft.themes, seedTheme] })
    }
  }, [draftId, seedTheme, contextTags, draft.themes, dispatch])

  // ── Mutations ────────────────────────────────────────────────────────────────
  const deleteDraft = useDeleteDraft()
  const submitDraft = useSubmitDraft()

  // ── Modal state ──────────────────────────────────────────────────────────────
  const [showChangeFormat, setShowChangeFormat] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [showSubmit, setShowSubmit] = useState(false)
  // Submit in progress (flush + POST): drives the modal's pending state and
  // disables both Submit buttons. The ref blocks a second click that lands
  // before the re-render (QA-005: exactly one POST /submit/).
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  // Set right before leaving after a successful submit/delete, so the leave
  // guard never asks about changes that are already saved or moot.
  const leavingRef = useRef(false)
  // UXC-008: a field's validation message appears once the creator has left
  // THAT field (validate on blur), and every message once they try to submit.
  // Leaving the setup must not flag the punchline they have not reached yet.
  const [showErrors, setShowErrors] = useState(false)
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set())
  function markTouched(target: EventTarget) {
    const field = target instanceof Element ? target.closest('[data-field]')?.getAttribute('data-field') : null
    if (field && !touched.has(field)) setTouched(new Set(touched).add(field))
  }

  // ── Analytics: track editor opened on mount ───────────────────────────────────
  useEffect(() => {
    track('editor_opened', { format: draft.format, mode: draftId ? 'edit' : 'new' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Navigation-away guard (beforeunload — tab close / hard navigation) ────────
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (hasPendingChanges && !leavingRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasPendingChanges])

  // ── In-app navigation guard (useBlocker — React Router data router) ───────────
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    !leavingRef.current && hasPendingChanges && currentLocation.pathname !== nextLocation.pathname
  )
  React.useEffect(() => {
    if (blocker.state === 'blocked') {
      const ok = window.confirm('You have unsaved changes. Leave this page?')
      if (ok) blocker.proceed?.()
      else blocker.reset?.()
    }
  }, [blocker])

  // ── Validation ───────────────────────────────────────────────────────────────
  const rule = formats.find((f) => f.slug === draft.format)
  // D-08: who the joke is for is a required, explicit choice (nothing is
  // preselected), so a missing rating blocks Submit like a missing field.
  const errors = rule ? validate(toJokePayload(draft), rule, { ageRating: draft.ageRating }) : {}
  const canSubmit = !!rule && Object.keys(errors).length === 0

  // ── Lazy editor from registry ─────────────────────────────────────────────────
  const Editor = EDITOR_BY_FORMAT[draft.format]

  // ── Handlers ─────────────────────────────────────────────────────────────────

  function handleConfirmFormat(slug: FormatSlug) {
    track('format_changed', { from: draft.format, to: slug })
    dispatch({ type: 'changeFormat', format: slug })
    setShowChangeFormat(false)
  }

  function handleDelete() {
    if (liveId == null) return
    track('draft_deleted', { draftId: liveId, format: draft.format })
    deleteDraft.mutate(liveId, {
      onSuccess: () => {
        leavingRef.current = true
        toast({ message: 'Draft deleted', variant: 'success' })
        navigate('/create')
      },
      onError: () => {
        toast({ message: "Couldn't delete the draft. Please try again.", variant: 'error' })
      },
    })
    setShowDelete(false)
  }

  async function handleSubmit() {
    if (liveId == null || submittingRef.current) return
    setShowErrors(true)
    submittingRef.current = true
    setSubmitting(true)
    // UXC-005: the last keystrokes may still sit in the autosave debounce (or
    // an in-flight PATCH). Save them first so the submitted entry is complete.
    const saved = await flush()
    if (!saved) {
      submittingRef.current = false
      setSubmitting(false)
      toast({ message: saveFailedMessage(getLastError()), variant: 'error' })
      return
    }
    submitDraft.mutate(liveId, {
      onSuccess: () => {
        track('submit_succeeded', { draftId: liveId, format: draft.format })
        leavingRef.current = true
        setShowSubmit(false)
        toast({
          message: "Sent for review. We'll notify you once it's reviewed.",
          variant: 'success',
        })
        navigate('/create')
      },
      onError: (err) => {
        submittingRef.current = false
        setSubmitting(false)
        // A server-side validation answer means the joke needs editing: close
        // the dialog so the editor is usable. A network failure keeps it open
        // so the creator can simply confirm again.
        if ((err as { response?: unknown } | null)?.response) setShowSubmit(false)
        toast({ message: submitErrorMessage(err), variant: 'error' })
      },
    })
  }

  // ── Footer ────────────────────────────────────────────────────────────────────
  const footer = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        flexWrap: 'wrap',
        justifyContent: 'space-between',
      }}
    >
      <SaveIndicator
        saveState={saveState}
        lastSavedAt={lastSavedAt}
        onRetry={retry}
        errorReason={lastError}
      />
      <div style={{ display: 'flex', gap: 10 }}>
        <Button
          variant="outline"
          size="sm"
          disabled={liveId == null}
          onClick={() => setShowDelete(true)}
          aria-label="Delete draft"
          style={{ height: isMobile ? 44 : undefined }}
        >
          <Trash2 size={14} />
          Delete
        </Button>
        <Button
          variant="pill"
          size="sm"
          // Stays clickable on an incomplete draft so a submit attempt says
          // what is missing (validate on submit) instead of doing nothing.
          disabled={submitting || !rule || (canSubmit && liveId == null)}
          onClick={() => {
            setShowErrors(true)
            if (!canSubmit) {
              // Let the errors render, then put the user on the first one.
              setTimeout(() => {
                const invalid = document.querySelector<HTMLElement>('[aria-invalid="true"]')
                // The age-rating group is a fieldset: focus its first radio.
                const target = invalid?.matches('fieldset') ? invalid.querySelector<HTMLElement>('input') : invalid
                target?.focus()
              }, 0)
              return
            }
            setShowSubmit(true)
          }}
          style={{ height: isMobile ? 44 : undefined }}
        >
          Submit for review
        </Button>
      </div>
    </div>
  )

  return (
    <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
      <Seo
        title={`${rule ? `${rule.name} draft` : 'Draft'} · JokesFor`}
        canonicalPath={liveId != null ? `/create/${liveId}` : `/create/new/${formatSlug}`}
      />
      <FlowAppShell>
        <div style={{ padding: '40px 0', maxWidth: 1100, margin: '0 auto' }}>
          {/* Back navigation */}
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
              marginBottom: 24,
            }}
          >
            <ArrowLeft size={16} />
            Back
          </Link>

          {/* Editor shell */}
          <EditorShell
            formatLabel={rule?.name ?? draft.format}
            onChangeFormat={() => setShowChangeFormat(true)}
            footer={footer}
            preview={<PreviewPane payload={toJokePayload(draft)} />}
          >
            {/* Format-specific editor (lazy) */}
            <div onBlurCapture={(event) => markTouched(event.target)}>
              <Suspense fallback={<Skeleton style={{ height: 120, borderRadius: 16 }} />}>
                <Editor
                  draft={draft}
                  dispatch={dispatch}
                  errors={showErrors ? errors : Object.fromEntries(Object.entries(errors).filter(([field]) => touched.has(field)))}
                />
              </Suspense>
            </div>

            {/* English-only MVP (D-02): with one content language, no culture
                tags and no countries in the catalogue these controls would be
                a one-option select and two empty pickers. They show again as
                soon as the catalogue offers a choice, or the draft holds one. */}
            {(languages.length > 1 || draft.language !== (languages[0]?.code ?? 'en')) && (
            <label style={{ display: 'grid', gap: 6, marginTop: 24, fontSize: 14, fontWeight: 600 }}>Joke language
              <select value={draft.language} onChange={(event) => dispatch({ type: 'setMeta', field: 'language', value: event.target.value })} style={{ minHeight: 44, padding: '8px 12px', border: '1px solid #D4D4D8', borderRadius: 10, background: '#fff', font: 'inherit' }}>
                {!languages.some((item) => item.code === draft.language) && <option value={draft.language}>{draft.language}</option>}
                {languages.map((item) => <option key={item.code} value={item.code} lang={item.code}>{discovery?.languages.find((language) => language.code === item.code)?.native_name || item.native_name || item.name}</option>)}
              </select>
            </label>
            )}

            {/* Tag section */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 24 }}>
              <TagPicker
                label="Themes"
                options={pickable(contextTags, RETIRED_CONTEXT_TAGS, draft.themes)}
                selected={draft.themes}
                onChange={(v) => dispatch({ type: 'setTags', field: 'themes', value: v })}
              />
              <TagPicker
                label="Categories"
                options={pickable(tones, RETIRED_TONES, draft.categories)}
                selected={draft.categories}
                onChange={(v) => dispatch({ type: 'setTags', field: 'categories', value: v })}
              />
              {(cultureTags.length > 0 || draft.cultures.length > 0) && <TagPicker
                label="Cultures"
                options={cultureTags}
                selected={draft.cultures}
                onChange={(v) => dispatch({ type: 'setTags', field: 'cultures', value: v })}
              />}
              {discovery && (discovery.countries.length > 0 || (draft.countries ?? []).length > 0) && <TagPicker
                label="Countries"
                options={discovery.countries.map((country, index) => ({ id: index, slug: country.code, name: country.native_name || country.name }))}
                selected={draft.countries ?? []}
                onChange={(value) => dispatch({ type: 'setTags', field: 'countries', value })}
              />}
              <AgeRatingRadio
                options={ageRatings}
                value={draft.ageRating}
                onChange={(v) => dispatch({ type: 'setMeta', field: 'ageRating', value: v })}
                error={showErrors ? errors.ageRating : undefined}
              />
            </div>
          </EditorShell>

          {/* Modals */}
          <ChangeFormatModal
            open={showChangeFormat}
            current={draft.format}
            onClose={() => setShowChangeFormat(false)}
            onConfirm={handleConfirmFormat}
            formats={formats}
          />
          <DeleteDraftModal
            open={showDelete}
            onClose={() => setShowDelete(false)}
            onConfirm={handleDelete}
            draftLabel={draftLabelFor(draft, rule?.name ?? draft.format)}
          />
          <SubmitConfirmModal
            open={showSubmit}
            onClose={() => setShowSubmit(false)}
            onConfirm={handleSubmit}
            pending={submitting}
          />
        </div>
      </FlowAppShell>
    </div>
  )
}

// ── NewEditor ─────────────────────────────────────────────────────────────────

interface NewEditorProps {
  formatSlug: FormatSlug
}

function NewEditor({ formatSlug }: NewEditorProps) {
  // "Write a <Theme> joke" carries ?theme=<slug> (a community slug is its
  // theme slug). EditorInner adds it to the new draft's Themes once the catalog
  // confirms it; existing drafts never read the param, so their themes are
  // never overridden.
  const [searchParams] = useSearchParams()
  const theme = readThemeParam(searchParams)
  return <EditorInner key={formatSlug} draftId={null} formatSlug={formatSlug} seedTheme={theme} />
}

// ── ExistingEditor ────────────────────────────────────────────────────────────

interface ExistingEditorProps {
  draftId: number
}

function ExistingEditor({ draftId }: ExistingEditorProps) {
  const navigate = useNavigate()
  const { data: draft, isLoading, isError, isFetchedAfterMount, error, refetch, isFetching } = useDraft(draftId)
  // Saved categories come back as names; the editor needs the catalogue to
  // seed them as slugs, so wait for it (or its failure) before seeding.
  const { data: categoryCatalog = [], isPending: categoriesPending } = useTones()

  // Redirect to view-only page if draft is no longer editable
  useEffect(() => {
    if (draft && (draft.status === 'pending' || draft.status === 'published')) {
      navigate(`/create/${draftId}/view`, { replace: true })
    }
  }, [draft, draftId, navigate])

  // Wait for the refetch that runs on every mount (useDraft: refetchOnMount
  // 'always') before seeding the editor. EditorInner copies `initial` into its
  // reducer once, so seeding it from a stale cache entry (e.g. one written
  // before the last autosave) would show old text and the next keystroke would
  // overwrite the saved joke (UXC-002).
  if (isLoading || (!isFetchedAfterMount && !isError) || (categoriesPending && !isError)) {
    return (
      <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
        <FlowAppShell>
          <div style={{ padding: '40px 0', maxWidth: 1100, margin: '0 auto' }}>
            <Skeleton style={{ height: 40, borderRadius: 10, marginBottom: 24, width: 80 }} />
            <Skeleton style={{ height: 52, borderRadius: 14, marginBottom: 16 }} />
            <Skeleton style={{ height: 200, borderRadius: 16, marginBottom: 16 }} />
            <Skeleton style={{ height: 100, borderRadius: 16 }} />
          </div>
        </FlowAppShell>
      </div>
    )
  }

  if (isError || !draft) {
    // Say which of the two happened: a 4xx will not change on a retry (the
    // draft was deleted or is not this account's); anything else may.
    const notFound = isClientError(error)
    return (
      <div style={{ minHeight: '100vh', background: '#FBFAF7' }}>
        <Seo title={`${notFound ? 'Draft not found' : "Couldn't load draft"} · JokesFor`} canonicalPath={`/create/${draftId}`} />
        <FlowAppShell>
          <div style={{ padding: '40px 0', maxWidth: 720, margin: '0 auto' }}>
            <div
              role="alert"
              style={{
                padding: 32,
                borderRadius: 16,
                background: '#FEF2F2',
                border: '1px solid #FEE2E2',
                textAlign: 'center',
              }}
            >
              <h1 style={{ color: '#991B1B', fontWeight: 700, fontSize: 20, margin: '0 0 8px' }}>
                {notFound ? 'Draft not found' : "Couldn't load this draft"}
              </h1>
              <p style={{ color: '#991B1B', fontSize: 16, lineHeight: 1.5, margin: '0 0 12px' }}>
                {notFound
                  ? 'It may have been deleted, or it belongs to another account.'
                  : 'Check your connection and try again.'}
              </p>
              <div style={{ display: 'flex', gap: 16, justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
                {!notFound && (
                  <Button variant="outline" size="sm" disabled={isFetching} onClick={() => void refetch()} style={{ minHeight: 44 }}>
                    Try again
                  </Button>
                )}
                <Link to="/create" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: '#6A1CF6', fontWeight: 600, fontSize: 14 }}>
                  Back to your jokes
                </Link>
              </div>
            </div>
          </div>
        </FlowAppShell>
      </div>
    )
  }

  // Redirecting — render nothing while useEffect fires
  if (draft.status === 'pending' || draft.status === 'published') {
    return null
  }

  const initial = editorDraftFromSaved(draft, categoryCatalog)
  return (
    <EditorInner
      key={draftId}
      draftId={draftId}
      formatSlug={draft.format}
      initial={initial}
    />
  )
}

// ── EditorPage (root) ─────────────────────────────────────────────────────────

export function EditorPage() {
  const { formatSlug, draftId } = useParams<{
    formatSlug?: string
    draftId?: string
  }>()

  // New mode: /create/new/:formatSlug
  if (formatSlug !== undefined) {
    // Validate the slug
    const isValidSlug = (FORMAT_SLUGS as readonly string[]).includes(formatSlug)
    if (!isValidSlug) {
      // Redirect to picker — use useEffect pattern inside a tiny wrapper to keep render pure
      return <InvalidSlugRedirect />
    }
    return <NewEditor formatSlug={formatSlug as FormatSlug} />
  }

  // Existing mode: /create/:draftId
  if (draftId !== undefined) {
    const numId = Number(draftId)
    if (!numId || isNaN(numId)) {
      return <InvalidSlugRedirect />
    }
    return <ExistingEditor draftId={numId} />
  }

  // Fallback (shouldn't happen under normal routing)
  return <InvalidSlugRedirect />
}

// ── InvalidSlugRedirect ───────────────────────────────────────────────────────
// Tiny component that fires a redirect via useEffect (keeps render pure).

function InvalidSlugRedirect() {
  const navigate = useNavigate()
  useEffect(() => {
    navigate('/create/new', { replace: true })
  }, [navigate])
  return null
}
