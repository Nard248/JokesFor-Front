/**
 * EditorPage tests — integration-level wiring contracts.
 *
 * Strategy:
 *  - Mock FlowAppShell as a passthrough (avoids auth/streak coupling).
 *  - Mock useAutosave so tests control the editor state directly without
 *    needing real debounce timers or network. This makes the wiring tests
 *    deterministic and fast.
 *  - For the "typing enables Submit" test we return a controllable dispatch
 *    that updates state in the mock.
 *  - Invalid slug redirect is tested via a memory router catch route.
 *  - useBlocker requires a data router; all tests that render EditorInner use
 *    createMemoryRouter + RouterProvider. The invalid-slug redirect test renders
 *    InvalidSlugRedirect (not EditorInner) so it can keep MemoryRouter.
 *
 * Tests:
 *  1. New mode (oneliner): renders editor textarea + preview region; Submit disabled initially.
 *  2. Typing into the textarea enables Submit once text is non-empty.
 *  3. Invalid slug → redirects to /create/new.
 *  4. Submit path: clicking Submit opens SubmitConfirmModal; confirming calls submitDraft.mutate.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@/components/ui/toast-provider'

vi.mock('@/features/discovery/api', () => ({
  useDiscoveryCatalog: () => ({ data: { languages: [], countries: [{ code: 'ES', name: 'Spain', native_name: 'España', language_codes: ['es'] }] } }),
}))

// ── Passthrough mock for FlowAppShell ────────────────────────────────────────
vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="shell">{children}</div>
  ),
}))

// ── Mock useAutosave with a controllable implementation ──────────────────────
// We store the dispatch so tests can call it to simulate typing.
// The draft state starts as emptyEditorDraft(formatSlug); calling dispatch
// with setField updates it so validation recalculates.

import { emptyEditorDraft, editorReducer } from '@/features/create'
import type { EditorDraft, EditorAction, FormatSlug, SaveState } from '@/features/create'

interface MockAutosaveState {
  /** Re-renders the component using the hook (set on every hook call). */
  rerender?: () => void
  draft: EditorDraft
  dispatch: (a: EditorAction) => void
  saveState: SaveState
  lastSavedAt: number | null
  hasPendingChanges: boolean
  draftId: number | null
  retry: () => void
  flush: () => Promise<boolean>
  lastError?: string | null
}

// Mutable holder so tests can replace the return value
let mockAutosaveReturn: MockAutosaveState | null = null

// Mutable holder for the submit mutate spy
const mockSubmitMutate = vi.fn()

// The mock factory — called by useAutosave inside the component
function buildMockAutosave(formatSlug: FormatSlug, initial?: EditorDraft): MockAutosaveState {
  let draft = initial ?? emptyEditorDraft(formatSlug)

  const state: MockAutosaveState = {
    get draft() { return draft },
    dispatch: (action: EditorAction) => {
      draft = editorReducer(draft, action)
      // Re-render the consumer so the UI reflects the new draft (tests use waitFor)
      state.rerender?.()
    },
    saveState: 'idle',
    lastSavedAt: null,
    hasPendingChanges: false,
    draftId: null,
    retry: vi.fn(),
    flush: vi.fn().mockResolvedValue(true),
  }
  return state
}

vi.mock('@/features/create', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/create')>()
  return {
    ...original,
    useAutosave: (args: { draftId: number | null; formatSlug: FormatSlug; initial?: EditorDraft }) => {
      // Build a fresh mock state on each call (component remount)
      const [, setTick] = React.useState(0)
      if (!mockAutosaveReturn) {
        mockAutosaveReturn = buildMockAutosave(args.formatSlug, args.initial)
      }
      mockAutosaveReturn.rerender = () => setTick((t) => t + 1)
      return mockAutosaveReturn
    },
    useSubmitDraft: () => ({ mutate: mockSubmitMutate }),
    // useDraft: keep real (for existing-mode test we use real mock adapter)
  }
})

import { EditorPage } from './EditorPage'
import { contentAdapter } from '@/features/create/adapter'

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * makeDataRouterWrapper — wraps EditorPage in a createMemoryRouter so that
 * useBlocker (which requires a data router) works correctly in tests.
 */
function makeDataRouterWrapper(
  initialPath: string,
  qc: QueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const router = createMemoryRouter(
    [
      { path: '/create/new/:formatSlug', element: <EditorPage /> },
      { path: '/create/:draftId', element: <EditorPage /> },
      { path: '/create/new', element: <div data-testid="format-picker">format picker</div> },
      { path: '/create', element: <div data-testid="hub-page">hub</div> },
    ],
    { initialEntries: [initialPath] },
  )

  return (
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  // Reset mock autosave state before each test
  mockAutosaveReturn = null
  mockSubmitMutate.mockReset()
  vi.restoreAllMocks()
})

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('EditorPage — new mode (oneliner)', () => {
  it('renders the one-liner editor textarea and a preview region', async () => {
    render(makeDataRouterWrapper('/create/new/oneliner'))

    // The EditorShell renders data-testid="editor-pane" and data-testid="preview-pane"
    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
      expect(screen.getByTestId('preview-pane')).toBeDefined()
    })

    // OneLinerEditor renders a textarea (data-slot="textarea").
    // The editor is loaded via React.lazy — wait for the Suspense to resolve.
    await waitFor(() => {
      const textarea = document.querySelector('[data-slot="textarea"]')
      expect(textarea).not.toBeNull()
    })
  })

  it('Submit on a blank draft says what is missing and opens no confirm (UXC-008 validate on submit)', async () => {
    render(makeDataRouterWrapper('/create/new/oneliner'))

    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })
    // Wait for the format rules: from here on the blank one-liner IS invalid.
    expect((await screen.findAllByText('One-liner')).length).toBeGreaterThan(0)
    const textarea = document.querySelector('[data-slot="textarea"]') as HTMLTextAreaElement

    const submitBtn = screen.getByRole('button', { name: /submit for review/i })
    fireEvent.click(submitBtn)

    // Both missing pieces are named: the text and (D-08) who the joke is for.
    const alerts = await screen.findAllByRole('alert')
    expect(alerts.map((a) => a.textContent)).toEqual(
      expect.arrayContaining(['Write your joke first.', 'Choose who this joke is for.']),
    )
    expect(textarea).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(document.activeElement).toBe(textarea))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(mockSubmitMutate).not.toHaveBeenCalled()
  })
})

describe('EditorPage — typing enables Submit', () => {
  it('typing into the one-liner textarea updates the value', async () => {
    render(makeDataRouterWrapper('/create/new/oneliner'))

    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })

    // OneLinerEditor uses a <textarea data-slot="textarea">
    const textarea = document.querySelector('[data-slot="textarea"]') as HTMLTextAreaElement
    expect(textarea).not.toBeNull()

    // fireEvent.change calls onChange → dispatch({type:'setField', field:'text', value})
    // This updates mock draft state. Component re-renders with new draft.text.
    fireEvent.change(textarea, {
      target: { value: 'Why did the cat cross the road? To prove it was not chicken!' },
    })

    await waitFor(() => {
      const ta = document.querySelector('[data-slot="textarea"]') as HTMLTextAreaElement
      expect(ta.value).toBe('Why did the cat cross the road? To prove it was not chicken!')
    })
  })
})

describe('EditorPage — invalid slug redirect', () => {
  it('redirects to /create/new when given an invalid slug', async () => {
    // InvalidSlugRedirect does not call useBlocker (rendered before EditorInner),
    // so this test can use MemoryRouter without issue.
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })

    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={['/create/new/bogus']}>
            <Routes>
              <Route path="/create/new/:formatSlug" element={<EditorPage />} />
              <Route
                path="/create/new"
                element={<div data-testid="format-picker">format picker</div>}
              />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    )

    await waitFor(() => {
      expect(screen.getByTestId('format-picker')).toBeDefined()
    })
  })
})

describe('EditorPage — submit path', () => {
  it('clicking Submit opens SubmitConfirmModal; confirming calls submitDraft.mutate with the draft id', async () => {
    // Override mockAutosaveReturn before render: valid draft + liveId 99, canSubmit=true.
    // We pre-build the state with a long enough text so the oneliner validates.
    const validText = 'Why did the chicken cross the road? To get to the other side!'
    const validDraft = emptyEditorDraft('oneliner' as FormatSlug)
    validDraft.text = validText
    // D-08: who the joke is for must be chosen before submitting.
    validDraft.ageRating = 'family-friendly'

    mockAutosaveReturn = {
      draft: validDraft,
      dispatch: vi.fn(),
      saveState: 'idle',
      lastSavedAt: Date.now(),
      hasPendingChanges: false,
      draftId: 99,
      retry: vi.fn(),
      flush: vi.fn().mockResolvedValue(true),
    }

    render(makeDataRouterWrapper('/create/new/oneliner'))

    // Wait for the editor shell to appear
    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })

    // Submit button should now be enabled (draft is valid + liveId is set)
    const submitBtn = screen.getByRole('button', { name: /submit for review/i })
    await waitFor(() => {
      expect((submitBtn as HTMLButtonElement).disabled).toBe(false)
    })

    // Click Submit — should open SubmitConfirmModal
    fireEvent.click(submitBtn)

    // Modal should be visible — SubmitConfirmModal adds a "Submit" button (exact text)
    // alongside the existing "Submit for review" footer button. Wait for both.
    await waitFor(() => {
      const allSubmitBtns = screen.getAllByRole('button', { name: /submit/i })
      // At least 2: "Submit for review" (footer) + "Submit" (modal confirm)
      expect(allSubmitBtns.length).toBeGreaterThanOrEqual(2)
    })

    // Click the modal's "Submit" confirm button (exact text, not "Submit for review")
    const allSubmitBtns = screen.getAllByRole('button', { name: /submit/i })
    const modalConfirm = allSubmitBtns.find(
      (b) => b.textContent?.trim() === 'Submit',
    )!
    expect(modalConfirm).toBeDefined()
    fireEvent.click(modalConfirm)

    // submitDraft.mutate should have been called with draftId=99
    await waitFor(() => {
      expect(mockSubmitMutate).toHaveBeenCalledWith(99, expect.any(Object))
    })
  })
})

describe('EditorPage — age rating is an explicit choice (D-08, UXC-010)', () => {
  it('a complete joke with no rating chosen does not open the confirm and says "Choose who this joke is for."', async () => {
    const draft = emptyEditorDraft('oneliner' as FormatSlug)
    draft.text = 'Why did the chicken cross the road? To get to the other side!'
    mockAutosaveReturn = {
      draft,
      dispatch: vi.fn(),
      saveState: 'idle',
      lastSavedAt: Date.now(),
      hasPendingChanges: false,
      draftId: 99,
      retry: vi.fn(),
      flush: vi.fn().mockResolvedValue(true),
    }
    render(makeDataRouterWrapper('/create/new/oneliner'))
    await waitFor(() => expect(screen.getByTestId('editor-pane')).toBeDefined())
    const submitBtn = screen.getByRole('button', { name: /submit for review/i })
    await waitFor(() => expect((submitBtn as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(submitBtn)
    await waitFor(() => expect(screen.getByText('Choose who this joke is for.')).toBeDefined())
    expect(screen.queryAllByRole('button', { name: /submit/i }).find((b) => b.textContent?.trim() === 'Submit')).toBeUndefined()
    expect(mockSubmitMutate).not.toHaveBeenCalled()
  })
})

describe('EditorPage — ?theme= preselect ("Write a <Theme> joke")', () => {
  it('preselects the theme in a brand-new draft', async () => {
    render(makeDataRouterWrapper('/create/new/oneliner?theme=food'))

    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })
    // Added once the catalog loads, and rendered as a removable chip.
    expect(await screen.findByRole('button', { name: 'Remove Food' })).toBeDefined()
    expect(mockAutosaveReturn?.draft.themes).toEqual(['food'])
  })

  it('keeps the slug out of the draft until the catalog confirms it', async () => {
    let resolveCatalog: (tags: Awaited<ReturnType<typeof contentAdapter.contextTags>>) => void = () => {}
    const realTags = await contentAdapter.contextTags()
    vi.spyOn(contentAdapter, 'contextTags').mockReturnValue(
      new Promise((resolve) => {
        resolveCatalog = resolve
      }),
    )
    render(makeDataRouterWrapper('/create/new/oneliner?theme=food'))

    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })
    // Catalog still loading: nothing an autosave PATCH could send yet.
    expect(mockAutosaveReturn?.draft.themes).toEqual([])

    resolveCatalog(realTags)
    await waitFor(() => {
      expect(mockAutosaveReturn?.draft.themes).toEqual(['food'])
    })
  })

  it('never adds a slug that is not a real theme', async () => {
    render(makeDataRouterWrapper('/create/new/oneliner?theme=not-a-theme'))

    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })
    // Let the catalog load, then confirm the unknown slug never landed.
    expect((await screen.findAllByRole('button', { name: 'Food' })).length).toBeGreaterThan(0)
    expect(mockAutosaveReturn?.draft.themes).toEqual([])
  })

  it('never adds the slug when the catalog request fails', async () => {
    const failed = vi.spyOn(contentAdapter, 'contextTags').mockRejectedValue(new Error('network'))
    render(makeDataRouterWrapper('/create/new/oneliner?theme=food'))

    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })
    await waitFor(() => {
      expect(failed).toHaveBeenCalled()
    })
    expect(mockAutosaveReturn?.draft.themes).toEqual([])
  })

  it("never overrides an existing draft's themes", async () => {
    // Mock-adapter seed draft 1 is a `setup` draft tagged ['science'].
    render(makeDataRouterWrapper('/create/1?theme=food'))

    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })
    expect(mockAutosaveReturn?.draft.themes).toEqual(['science'])
  })
})

describe('EditorPage — language and country metadata', () => {
  it('saves the selected language and country through the editor reducer', async () => {
    render(makeDataRouterWrapper('/create/new/oneliner'))
    await screen.findByRole('option', { name: 'Spanish' })
    fireEvent.change(screen.getByLabelText('Joke language'), { target: { value: 'es' } })
    expect(mockAutosaveReturn?.draft.language).toBe('es')
    fireEvent.click(screen.getByRole('button', { name: 'España' }))
    expect(mockAutosaveReturn?.draft.countries).toEqual(['ES'])
  })
})

describe('EditorPage — English-only catalogue (D-02, MOB-011)', () => {
  it('hides the one-option language select when only English is offered', async () => {
    vi.spyOn(contentAdapter, 'languages').mockResolvedValue([{ code: 'en', name: 'English', native_name: 'English' }] as never)
    render(makeDataRouterWrapper('/create/new/oneliner'))
    await waitFor(() => expect(screen.getByTestId('editor-pane')).toBeDefined())
    await new Promise((r) => setTimeout(r, 150))
    expect(screen.queryByLabelText('Joke language')).toBeNull()
  })
})

describe('EditorPage — retired tags (D-09, COPY-009)', () => {
  it('offers Puns only as a category and Kid-safe not as a category', async () => {
    vi.spyOn(contentAdapter, 'contextTags').mockResolvedValue([
      { id: 1, slug: 'work', name: 'Work' },
      { id: 2, slug: 'puns', name: 'Puns' },
    ])
    vi.spyOn(contentAdapter, 'tones').mockResolvedValue([
      { id: 1, slug: 'puns', name: 'Puns' },
      { id: 2, slug: 'kid-safe', name: 'Kid-safe' },
    ])
    render(makeDataRouterWrapper('/create/new/oneliner'))
    await screen.findAllByRole('button', { name: /^Work/, hidden: true })
    expect(screen.getAllByRole('button', { name: /^Puns/, hidden: true })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Kid-safe/, hidden: true })).toBeNull()
  })
})

describe('EditorPage — reopening a draft in the same session (UXC-002)', () => {
  it('waits for the refetch and seeds the editor with the server text, not a stale cache entry', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const serverDraft = await contentAdapter.getDraft(1)
    // A stale detail entry, e.g. the empty create response from earlier in the session.
    qc.setQueryData(['create', 'drafts', 1], { ...serverDraft, setup: '', punchline: '', text: '' })

    let resolveFetch: (d: typeof serverDraft) => void = () => {}
    vi.spyOn(contentAdapter, 'getDraft').mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve
      }),
    )
    render(makeDataRouterWrapper('/create/1', qc))

    // While the refetch is in flight the editor is NOT mounted from the stale entry.
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('editor-pane')).toBeNull()
    expect(mockAutosaveReturn).toBeNull()

    resolveFetch({ ...serverDraft, setup: 'Server setup', punchline: 'Server punchline' })
    await waitFor(() => {
      expect(screen.getByTestId('editor-pane')).toBeDefined()
    })
    expect(mockAutosaveReturn?.draft.setup).toBe('Server setup')
    expect(mockAutosaveReturn?.draft.punchline).toBe('Server punchline')
  })
})

describe('EditorPage — validation timing (UXC-008)', () => {
  it('shows no validation message on a fresh editor until a field is left', async () => {
    render(makeDataRouterWrapper('/create/new/oneliner'))
    const textarea = (await waitFor(() => {
      const el = document.querySelector('[data-slot="textarea"]')
      expect(el).not.toBeNull()
      return el
    })) as HTMLTextAreaElement

    // Wait for the format rules: from here on the blank one-liner IS invalid.
    expect((await screen.findAllByText('One-liner')).length).toBeGreaterThan(0)
    const pane = screen.getByTestId('editor-pane')
    // ...but nothing is shouted before any input.
    expect(pane.querySelector('[role="alert"]')).toBeNull()
    expect(textarea.getAttribute('aria-describedby')).toBeNull()

    fireEvent.focus(textarea)
    fireEvent.blur(textarea)

    await waitFor(() => {
      expect(pane.querySelector('[role="alert"]')).not.toBeNull()
    })
  })
})

describe('EditorPage — validate on blur flags only the field that was left (UXC-008 r1b)', () => {
  it('leaving the setup does not flag the punchline the creator has not reached yet', async () => {
    render(makeDataRouterWrapper('/create/new/setup'))
    expect((await screen.findAllByText('Setup → Punchline')).length).toBeGreaterThan(0)
    const setup = await waitFor(() => {
      const el = document.querySelector<HTMLTextAreaElement>('[data-field="setup"]')
      expect(el).not.toBeNull()
      return el!
    })
    const punchline = document.querySelector<HTMLTextAreaElement>('[data-field="punchline"]')!
    const pane = screen.getByTestId('editor-pane')

    fireEvent.focus(setup)
    fireEvent.blur(setup)

    await waitFor(() => expect(setup.getAttribute('aria-invalid')).toBe('true'))
    expect(punchline.getAttribute('aria-invalid')).toBeNull()
    expect(pane).not.toHaveTextContent('Add the punchline.')
    expect(screen.queryByText('Choose who this joke is for.')).toBeNull()

    fireEvent.focus(punchline)
    fireEvent.blur(punchline)
    await waitFor(() => expect(punchline.getAttribute('aria-invalid')).toBe('true'))
  })
})

describe('EditorPage — delete names the draft and confirms it (UXC-012)', () => {
  function seedDraft(text: string) {
    const d = emptyEditorDraft('oneliner' as FormatSlug)
    d.text = text
    mockAutosaveReturn = {
      draft: d,
      dispatch: vi.fn(),
      saveState: 'saved',
      lastSavedAt: Date.now(),
      hasPendingChanges: false,
      draftId: 77,
      retry: vi.fn(),
      flush: vi.fn().mockResolvedValue(true),
    }
  }

  it('names the draft by its text and toasts "Draft deleted" after deleting', async () => {
    seedDraft('Why do bees hum? Because they forgot the words.')
    const del = vi.spyOn(contentAdapter, 'deleteDraft').mockResolvedValue(undefined as never)
    render(makeDataRouterWrapper('/create/new/oneliner'))

    fireEvent.click(await screen.findByRole('button', { name: 'Delete draft' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Why do bees hum? Because they forgot the words.')

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(del).toHaveBeenCalledWith(77))
    expect(await screen.findByText('Draft deleted')).toBeInTheDocument()
    expect(await screen.findByTestId('hub-page')).toBeInTheDocument()
  })

  it('names an empty draft "Untitled <format>"', async () => {
    seedDraft('')
    render(makeDataRouterWrapper('/create/new/oneliner'))
    // Wait for the format catalog so the label uses the format's name.
    expect((await screen.findAllByText('One-liner')).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Untitled one-liner')
  })
})

describe('EditorPage — a draft that cannot be opened (A11Y-014 r1b)', () => {
  it('a 404 names the page, has an h1, says why, and is not retried', async () => {
    const getDraft = vi
      .spyOn(contentAdapter, 'getDraft')
      .mockRejectedValue(Object.assign(new Error('Not Found'), { response: { status: 404 } }))
    // The app's default retry policy (one retry) — the 404 must still be fetched once.
    const qc = new QueryClient()
    render(makeDataRouterWrapper('/create/489', qc))
    expect(await screen.findByRole('heading', { level: 1, name: 'Draft not found' })).toBeInTheDocument()
    expect(screen.getByText('It may have been deleted, or it belongs to another account.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    await waitFor(() => expect(document.title).toBe('Draft not found · JokesFor'))
    expect(getDraft).toHaveBeenCalledTimes(1)
    getDraft.mockRestore()
  })

  it('a network failure offers Try again', async () => {
    const getDraft = vi.spyOn(contentAdapter, 'getDraft').mockRejectedValue(new Error('Network Error'))
    render(makeDataRouterWrapper('/create/489'))
    expect(await screen.findByRole('heading', { level: 1, name: "Couldn't load this draft" })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    getDraft.mockRestore()
  })
})
