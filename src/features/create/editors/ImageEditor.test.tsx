import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ImageEditor } from './ImageEditor'
import { emptyEditorDraft, editorReducer, type EditorAction } from '../editor-state'
import { contentAdapter } from '../adapter'

vi.mock('../adapter', () => ({
  contentAdapter: {
    uploadMedia: vi.fn(async () => ({
      id: 'up-1', kind: 'image', url: 'blob:mock', poster_url: null,
      width: 800, height: 600, duration_ms: null, is_gif: false,
    })),
  },
}))

function renderEditor() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  let draft = emptyEditorDraft('image')
  const dispatch = vi.fn((a: EditorAction) => { draft = editorReducer(draft, a) })
  const utils = render(
    <QueryClientProvider client={qc}>
      <ImageEditor draft={draft} dispatch={dispatch} />
    </QueryClientProvider>,
  )
  return { dispatch, get draft() { return draft }, ...utils }
}

describe('ImageEditor', () => {
  it('has a caption field wired to setField setup', () => {
    const { dispatch } = renderEditor()
    fireEvent.change(screen.getByLabelText(/caption/i), { target: { value: 'my caption' } })
    expect(dispatch).toHaveBeenCalledWith({ type: 'setField', field: 'setup', value: 'my caption' })
  })

  it('uploads a picked file and dispatches setMedia with the returned asset', async () => {
    const { dispatch } = renderEditor()
    const file = new File(['x'], 'joke.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('image-file-input'), { target: { files: [file] } })
    await waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'setMedia' }),
      ),
    )
  })

  // SWARM-027: show why the server rejected the image.
  it('shows the server reason when an upload is rejected with {detail}', async () => {
    vi.mocked(contentAdapter.uploadMedia).mockRejectedValueOnce({
      response: { status: 400, data: { detail: 'Not a valid image.' } },
    })
    renderEditor()
    const file = new File(['x'], 'joke.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('image-file-input'), { target: { files: [file] } })

    expect(await screen.findByRole('alert')).toHaveTextContent('Not a valid image.')
  })

  // WP-24 r1b: the upload error is linked to the control that picks the file
  // (rule 3.3 errors linked to fields) and reads at 14px.
  it('links the upload error to the Add image control', async () => {
    vi.mocked(contentAdapter.uploadMedia).mockRejectedValueOnce({
      response: { status: 400, data: { detail: 'Not a valid image.' } },
    })
    renderEditor()
    const file = new File(['x'], 'joke.png', { type: 'image/png' })
    fireEvent.change(screen.getByTestId('image-file-input'), { target: { files: [file] } })
    const alert = await screen.findByRole('alert')
    const control = screen.getByRole('button', { name: /add image/i })
    expect(control.getAttribute('aria-invalid')).toBe('true')
    expect(control.getAttribute('aria-describedby')?.split(' ')).toContain(alert.id)
    expect(alert).toHaveStyle({ fontSize: '14px' })
  })
})
