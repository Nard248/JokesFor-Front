/**
 * EditorPage submit flow with the REAL autosave engine (UXC-005, QA-005, UXC-001).
 *
 * EditorPage.test.tsx mocks useAutosave to test wiring; these tests keep the
 * real hook so the ordering between the autosave PATCH and POST /submit/ is
 * exercised end to end. contentAdapter calls are stubbed to resolve at once
 * (the mock store adds random latency) and record their call order.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ToastProvider } from '@/components/ui/toast-provider'

vi.mock('@/features/discovery/api', () => ({
  useDiscoveryCatalog: () => ({ data: { languages: [], countries: [] } }),
}))
vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))

import { EditorPage } from './EditorPage'
import { contentAdapter } from '@/features/create/adapter'
import type { ContentDraft } from '@/features/create'

function serverDraft(id: number, patch: Partial<ContentDraft> = {}): ContentDraft {
  return {
    id,
    format: 'oneliner',
    status: 'draft',
    text: '',
    setup: '',
    punchline: '',
    lines: null,
    themes: [],
    categories: [],
    cultures: [],
    countries: [],
    ageRating: 'family-friendly',
    language: 'en',
    source: 'original',
    lastEditedAt: new Date().toISOString(),
    rejectionReason: '',
    likes: null,
    stats: null,
    media: [],
    ...patch,
  }
}

function renderEditor() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const router = createMemoryRouter(
    [
      { path: '/create/new/:formatSlug', element: <EditorPage /> },
      { path: '/create/:draftId', element: <EditorPage /> },
      { path: '/create', element: <div data-testid="hub-page">hub</div> },
    ],
    { initialEntries: ['/create/new/oneliner'] },
  )
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </QueryClientProvider>,
  )
  return router
}

// Generous timeouts: these tests run the real 800 ms debounce, and the suite
// is often run beside other heavy suites.
const WAIT = { timeout: 5000 }
vi.setConfig({ testTimeout: 20000 })

let createSpy: ReturnType<typeof vi.spyOn>
let patchSpy: ReturnType<typeof vi.spyOn>
let submitSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  createSpy = vi.spyOn(contentAdapter, 'createDraft').mockImplementation(async () => serverDraft(501))
  patchSpy = vi
    .spyOn(contentAdapter, 'patchDraft')
    .mockImplementation(async (id, patch) => serverDraft(id, patch as Partial<ContentDraft>))
  submitSpy = vi
    .spyOn(contentAdapter, 'submitDraft')
    .mockImplementation(async (id) => serverDraft(id, { status: 'pending' }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

async function typeAndWaitForFirstSave(text: string) {
  const textarea = (await waitFor(() => {
    const el = document.querySelector('[data-slot="textarea"]')
    expect(el).not.toBeNull()
    return el
  }, WAIT)) as HTMLTextAreaElement
  fireEvent.change(textarea, { target: { value: text } })
  await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1), WAIT)
  await waitFor(() => expect(patchSpy).toHaveBeenCalledTimes(1), WAIT)
  return textarea
}

async function openSubmitDialog() {
  // D-08: nothing is preselected, so the creator chooses who the joke is for.
  const [everyone] = await screen.findAllByRole('radio', {}, WAIT)
  if (!(everyone as HTMLInputElement).checked) fireEvent.click(everyone)
  const footerSubmit = screen.getByRole('button', { name: /submit for review/i })
  await waitFor(() => expect(footerSubmit).not.toBeDisabled(), WAIT)
  fireEvent.click(footerSubmit)
  return screen.findByRole('button', { name: 'Submit' }, WAIT)
}

describe('EditorPage — submit saves the last keystroke first (UXC-005)', () => {
  it('sends the PATCH carrying the last keystroke before POST /submit/', async () => {
    const router = renderEditor()
    const textarea = await typeAndWaitForFirstSave('Why do bees hum? They forgot the words')

    // The last keystroke is still inside the 800 ms debounce when Submit is confirmed.
    fireEvent.change(textarea, { target: { value: 'Why do bees hum? They forgot the words end' } })
    const confirm = await openSubmitDialog()
    fireEvent.click(confirm)

    await waitFor(() => expect(submitSpy).toHaveBeenCalledTimes(1), WAIT)
    expect(patchSpy).toHaveBeenCalledTimes(2)
    expect(patchSpy.mock.calls[1][1]).toMatchObject({ text: 'Why do bees hum? They forgot the words end' })
    expect(patchSpy.mock.invocationCallOrder[1]).toBeLessThan(submitSpy.mock.invocationCallOrder[0])
    // Success leaves for the Studio without an "unsaved changes" prompt.
    await waitFor(() => expect(router.state.location.pathname).toBe('/create'), WAIT)
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('does not submit, and says so, when the final save fails', async () => {
    renderEditor()
    const textarea = await typeAndWaitForFirstSave('A joke that will not save')
    patchSpy.mockRejectedValueOnce(new Error('Network Error'))
    fireEvent.change(textarea, { target: { value: 'A joke that will not save!' } })
    const confirm = await openSubmitDialog()
    fireEvent.click(confirm)

    expect(await screen.findByText(/couldn't save your latest changes/i, {}, WAIT)).toBeInTheDocument()
    expect(submitSpy).not.toHaveBeenCalled()
    // The dialog stays open so the creator can try again.
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('names the same reason as the save indicator when the final save hits a server error', async () => {
    renderEditor()
    const textarea = await typeAndWaitForFirstSave('A joke the server rejects')
    patchSpy.mockRejectedValueOnce(Object.assign(new Error('Request failed'), { response: { status: 500, data: {} } }))
    fireEvent.change(textarea, { target: { value: 'A joke the server rejects!' } })
    const confirm = await openSubmitDialog()
    fireEvent.click(confirm)

    const toast = await screen.findByText(/couldn't save your latest changes/i, {}, WAIT)
    expect(toast.textContent).toMatch(/the server had a problem/i)
    expect(toast.textContent).not.toMatch(/check your connection/i)
    expect(submitSpy).not.toHaveBeenCalled()
  })
})

describe('EditorPage — single submission (QA-005)', () => {
  it('a double confirm sends exactly one POST and shows "Submitting…"', async () => {
    let resolveSubmit: (d: ContentDraft) => void = () => {}
    submitSpy.mockImplementation(() => new Promise<ContentDraft>((resolve) => { resolveSubmit = resolve }))
    renderEditor()
    await typeAndWaitForFirstSave('Double tap joke')
    const confirm = await openSubmitDialog()
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    const pendingBtn = await screen.findByRole('button', { name: 'Submitting…' }, WAIT)
    expect(pendingBtn).toBeDisabled()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /submit for review/i })).toBeDisabled()
    fireEvent.click(pendingBtn)

    await waitFor(() => expect(submitSpy).toHaveBeenCalledTimes(1), WAIT)
    resolveSubmit(serverDraft(501, { status: 'pending' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), WAIT)
    expect(submitSpy).toHaveBeenCalledTimes(1)
  })
})

describe('EditorPage — submit errors are explained (UXC-001)', () => {
  it('a 400 from /submit/ shows a toast in plain words', async () => {
    submitSpy.mockRejectedValue({
      response: { status: 400, data: { text: ['This field is required for oneliner format.'] } },
    })
    renderEditor()
    await typeAndWaitForFirstSave('A joke the server calls incomplete')
    const confirm = await openSubmitDialog()
    fireEvent.click(confirm)

    expect(await screen.findByText('Add your joke text before submitting.', {}, WAIT)).toBeInTheDocument()
    // Submit is usable again after the failure.
    await waitFor(() => expect(screen.getByRole('button', { name: /submit for review/i })).not.toBeDisabled(), WAIT)
  })
})
