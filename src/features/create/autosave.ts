/**
 * useAutosave — editor autosave engine (Phase 3)
 *
 * Responsibilities:
 *  - Manages a local EditorDraft via useReducer (seeded from initial or emptyEditorDraft)
 *  - On first meaningful change when draftId===null: creates the draft (guarded by creatingRef)
 *  - Debounces 800ms after each dispatch, then runs a serialized PATCH queue
 *  - Exposes a save-state machine: idle → debouncing → saving → saved | error
 *  - retry() re-runs the last PATCH; flush() force-saves immediately and
 *    resolves true only once every queued and in-flight change is saved
 *  - A failed save stays pending (guards stay on) and is retried when the
 *    browser comes back online; lastError says why it failed
 */
import { useReducer, useRef, useState, useCallback, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { contentAdapter } from './adapter'
import { useCreateDraft } from './mutations'
import { createKeys } from './queries'
import { editorReducer, emptyEditorDraft, hasAuthoredLines, toJokePayload } from './editor-state'
import type { EditorDraft, EditorAction } from './editor-state'
import type { ContentDraft, FormatSlug } from './types'
import { track } from './analytics'

export type SaveState = 'idle' | 'debouncing' | 'saving' | 'saved' | 'error'

export interface UseAutosave {
  draft: EditorDraft
  dispatch: (action: EditorAction) => void
  saveState: SaveState
  lastSavedAt: number | null
  hasPendingChanges: boolean
  /**
   * Why the last save failed, or null: 'offline' (the browser is offline),
   * 'network' (the request never got an answer), or a short server message.
   */
  lastError: string | null
  draftId: number | null
  retry: () => void
  /** Saves now (and waits for any in-flight save). Resolves true when the server has everything. */
  flush: () => Promise<boolean>
  /**
   * The failure reason as of right now. Unlike `lastError` (render state) it is
   * already current when an awaited flush() resolves false.
   */
  getLastError: () => string | null
}

/** Turns a failed save into the reason shown next to "Save failed". */
export function describeSaveError(err: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline'
  const response = (err as { response?: { status?: number; data?: unknown } } | null)?.response
  if (!response) return 'network'
  if ((response.status ?? 0) >= 500) return 'the server had a problem'
  const data = response.data
  if (data && typeof data === 'object') {
    const values = Object.values(data as Record<string, unknown>)
    for (const v of values) {
      const first = Array.isArray(v) ? v[0] : v
      if (typeof first === 'string' && first.trim()) return first.trim()
    }
  }
  return 'the change was not accepted'
}

/**
 * The toast shown when Submit cannot save the latest changes. It names the
 * same reason as the "Save failed — …" indicator, so the two never disagree
 * (a 500 used to say "check your connection" next to "the server had a problem").
 */
export function saveFailedMessage(reason: string | null): string {
  const head = "Couldn't save your latest changes"
  if (reason === 'offline') return `${head} — you're offline. Reconnect, then submit again.`
  if (reason === 'network') return `${head} — can't reach the server. Check your connection, then submit again.`
  if (reason === 'the server had a problem') return `${head} — the server had a problem. Wait a moment, then submit again.`
  if (reason) return `${head} — ${reason.replace(/[.!?]+$/, '')}. Fix it, then submit again.`
  return `${head}. Try again in a moment.`
}

function isMeaningful(draft: EditorDraft): boolean {
  const p = toJokePayload(draft)
  if (p.text.trim()) return true
  if (p.setup.trim()) return true
  if (p.punchline.trim()) return true
  // The seeded knock-knock opener is not the creator's writing (UXC-015).
  if (hasAuthoredLines(p.lines)) return true
  // An upload before any typing (image format) should still create the draft.
  if (draft.media.length > 0) return true
  return false
}

export function useAutosave(args: {
  draftId: number | null
  formatSlug: FormatSlug
  initial?: EditorDraft
  onCreated?: (id: number) => void
}): UseAutosave {
  const { formatSlug, initial, onCreated } = args

  // ── Local editor state ──────────────────────────────────────────────────────
  const [draft, dispatchRaw] = useReducer(
    editorReducer,
    undefined,
    () => initial ?? emptyEditorDraft(formatSlug)
  )

  // ── Draft ID ────────────────────────────────────────────────────────────────
  const [draftId, setDraftId] = useState<number | null>(args.draftId)
  const draftIdRef = useRef<number | null>(args.draftId)

  // ── Save state machine ──────────────────────────────────────────────────────
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const [lastError, setLastErrorState] = useState<string | null>(null)
  const lastErrorRef = useRef<string | null>(null)
  const setLastError = useCallback((reason: string | null) => {
    lastErrorRef.current = reason
    setLastErrorState(reason)
  }, [])
  const getLastError = useCallback(() => lastErrorRef.current, [])
  // Render-visible mirror of dirtyRef (changes queued behind an in-flight PATCH).
  // The ref drives the async coordination; this state drives hasPendingChanges,
  // since a ref must not be read during render.
  const [hasQueuedChanges, setHasQueuedChanges] = useState(false)

  // ── TanStack Query ──────────────────────────────────────────────────────────
  const queryClient = useQueryClient()
  const createDraftMutation = useCreateDraft()

  // ── Async coordination refs ─────────────────────────────────────────────────
  const creatingRef = useRef(false)
  const inFlightRef = useRef(false)
  const dirtyRef = useRef(false)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // The current PATCH run (resolves true when it ended with everything saved),
  // so flush() can wait for an in-flight save instead of racing it.
  const runPromiseRef = useRef<Promise<boolean> | null>(null)
  // Always read the latest draft state inside async callbacks
  const draftRef = useRef<EditorDraft>(draft)
  // Fix 4: guard post-await state setters against stale updates after unmount
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty
    if (mountedRef.current) setHasQueuedChanges(dirty)
  }, [])

  // ── Core PATCH runner (stable, reads refs) ──────────────────────────────────
  // We call contentAdapter.patchDraft directly so the promise resolves in a
  // single microtask tick — making timer-based tests deterministic.
  // After success we write the PATCH response into the detail cache and
  // invalidate the drafts list so useQuery subscribers stay in sync.
  //
  // Changes queued while a PATCH is in flight (dirtyRef) are flushed by looping,
  // and only after a SUCCESSFUL patch (Fix 2): an error ends the run and leaves
  // the queue for retry(). A loop rather than a recursive call keeps the
  // callback self-contained, so the React Compiler can preserve its memoization.
  const runPatch = useCallback((): Promise<boolean> => {
    const id = draftIdRef.current
    if (id === null) return Promise.resolve(false)

    inFlightRef.current = true
    const run = (async (): Promise<boolean> => {
      try {
        for (;;) {
          if (mountedRef.current) setSaveState('saving')
          let saved: ContentDraft
          try {
            const current = draftRef.current
            // Never send age_rating: null — the server rejects it (400) and every
            // autosave would fail. A null rating means "not chosen yet"; the
            // server keeps its default (adopted into local state on create).
            saved = await contentAdapter.patchDraft(id, {
              format: current.format,
              text: current.text,
              setup: current.setup,
              punchline: current.punchline,
              lines: current.lines,
              themes: current.themes,
              categories: current.categories,
              cultures: current.cultures,
              countries: current.countries,
              ...(current.ageRating !== null ? { ageRating: current.ageRating } : {}),
              language: current.language,
              source: current.source,
              media: current.media,
            })
          } catch (err) {
            // Fix 2: on error, leave the dirty queue as-is; recovery is via retry()
            // (or the window 'online' event).
            if (mountedRef.current) {
              setLastError(describeSaveError(err))
              setSaveState('error')
            }
            return false
          }
          // Keep the TanStack Query cache fresh: the detail entry becomes the
          // server's copy of what we just saved (so a same-session reopen is never
          // blank or stale) and the Studio list refetches its excerpt/timestamp.
          // A mock/legacy adapter may resolve without a body; fall back to a refetch.
          if (saved) {
            queryClient.setQueryData<ContentDraft>(createKeys.drafts.detail(id), saved)
          } else {
            queryClient.invalidateQueries({ queryKey: createKeys.drafts.detail(id) })
          }
          // `exact`: the list key prefixes every detail key; a prefix match would
          // refetch the open draft after each autosave.
          queryClient.invalidateQueries({ queryKey: createKeys.drafts.list, exact: true })
          // Fix 4: guard against stale state updates after unmount
          if (mountedRef.current) {
            setLastSavedAt(Date.now())
            setLastError(null)
            setSaveState('saved')
          }
          if (!dirtyRef.current) return true
          setDirty(false)
        }
      } finally {
        inFlightRef.current = false
      }
    })()
    runPromiseRef.current = run
    return run
    // runPatch is stable — all shared state is via refs
  }, [queryClient, setDirty, setLastError])

  // ── Schedule debounced PATCH ────────────────────────────────────────────────
  const schedulePatch = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null
      if (inFlightRef.current) {
        setDirty(true)
        return
      }
      runPatch()
    }, 800)
  }, [runPatch, setDirty])

  // ── Create the server draft (first meaningful change, or a retry) ─────────
  const startCreate = useCallback(() => {
    creatingRef.current = true
    setSaveState('debouncing')
    createDraftMutation.mutateAsync(formatSlug)
      .then((created) => {
        // Adopt the server's default age rating while the creator has not
        // picked one, so the radio shows what will be saved.
        if (draftRef.current.ageRating === null && created.ageRating) {
          const adopt: EditorAction = { type: 'setMeta', field: 'ageRating', value: created.ageRating }
          draftRef.current = editorReducer(draftRef.current, adopt)
          dispatchRaw(adopt)
        }
        draftIdRef.current = created.id
        setDraftId(created.id)
        track('draft_created', { format: formatSlug })
        onCreated?.(created.id)
        schedulePatch()
      })
      .catch((err) => {
        creatingRef.current = false
        setLastError(describeSaveError(err))
        setSaveState('error')
      })
  }, [createDraftMutation, formatSlug, onCreated, schedulePatch, setLastError])

  // ── Public dispatch ─────────────────────────────────────────────────────────
  const dispatch = useCallback(
    (action: EditorAction) => {
      const nextDraft = editorReducer(draftRef.current, action)
      draftRef.current = nextDraft
      dispatchRaw(action)

      // Create draft on first meaningful change
      if (draftIdRef.current === null && isMeaningful(nextDraft) && !creatingRef.current) {
        startCreate()
        return
      }

      if (draftIdRef.current !== null) {
        if (inFlightRef.current) {
          // A PATCH is already in flight — mark dirty so a follow-up runs after it settles.
          // We still set saveState to debouncing so hasPendingChanges reflects correctly.
          setDirty(true)
          setSaveState('debouncing')
        } else {
          setSaveState('debouncing')
          schedulePatch()
        }
      }
    },
    [startCreate, schedulePatch, setDirty]
  )

  // ── retry ───────────────────────────────────────────────────────────────────
  // With no draft yet (the create failed) it re-attempts the create; with a
  // PATCH already in flight it queues behind it instead of racing it.
  const retry = useCallback(() => {
    if (draftIdRef.current === null) {
      if (!creatingRef.current && isMeaningful(draftRef.current)) startCreate()
      return
    }
    if (inFlightRef.current) {
      setDirty(true)
      return
    }
    runPatch()
  }, [runPatch, setDirty, startCreate])

  // ── Retry automatically when the connection comes back (QA-003) ────────────
  useEffect(() => {
    if (saveState !== 'error') return
    const onOnline = () => retry()
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [saveState, retry])

  // ── flush ───────────────────────────────────────────────────────────────────
  // Fix 3: if a PATCH is already in-flight, do NOT start a second concurrent one.
  // Instead, mark dirty so the in-flight run saves the latest state after it,
  // and wait for that run. Resolves true only when everything reached the
  // server (UXC-005: Submit must not race ahead of the last keystroke).
  const flush = useCallback(async (): Promise<boolean> => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    if (draftIdRef.current === null) {
      // Nothing on the server yet: only "saved" if there is nothing to save.
      return !isMeaningful(draftRef.current)
    }
    if (inFlightRef.current && runPromiseRef.current) {
      setDirty(true)
      return runPromiseRef.current
    }
    return runPatch()
  }, [runPatch, setDirty])

  // ── Cleanup ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current)
      }
    }
  }, [])

  // Fix 1: hasPendingChanges must be true during a clean in-flight save,
  // not only when both in-flight AND dirty. hasQueuedChanges captures queued changes.
  // QA-003: a failed save is still unsaved work — keep the leave guards on.
  const hasPendingChanges =
    saveState === 'debouncing' ||
    saveState === 'saving' ||
    saveState === 'error' ||
    hasQueuedChanges

  return {
    draft,
    dispatch,
    saveState,
    lastSavedAt,
    hasPendingChanges,
    lastError,
    draftId,
    retry,
    flush,
    getLastError,
  }
}
