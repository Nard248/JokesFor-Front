import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { OneLinerEditor } from './OneLinerEditor'
import { ImageEditor } from './ImageEditor'
import { AudioEditor } from './AudioEditor'
import { VideoEditor } from './VideoEditor'
import { emptyEditorDraft } from '../editor-state'

// VIS-013: inline editor errors use the danger token (#A02B16), the same red
// as the sign-in error, not a hard-coded #DC2626.
describe('editor inline error colour', () => {
  it('uses var(--color-danger)', () => {
    render(
      <OneLinerEditor
        draft={emptyEditorDraft('oneliner')}
        dispatch={() => {}}
        errors={{ text: 'Write your joke.' }}
      />,
    )
    expect(screen.getByRole('alert').style.color).toBe('var(--color-danger)')
  })
})

// UXC-008 (r1a v2): the image, audio and video editors used a 12px #D33 error
// (4.37:1) inside the caption label, not announced and not linked to a field.
describe('media editor inline errors', () => {
  const cases = [
    ['image', ImageEditor],
    ['audio', AudioEditor],
    ['video', VideoEditor],
  ] as const
  for (const [format, Editor] of cases) {
    it(`${format}: caption and media errors are announced, linked and use the danger token`, () => {
      render(
        <QueryClientProvider client={new QueryClient()}>
          <Editor
            draft={emptyEditorDraft(format)}
            dispatch={() => {}}
            errors={{ setup: 'Write the setup.', media: 'Add a file.' }}
          />
        </QueryClientProvider>,
      )
      const alerts = screen.getAllByRole('alert')
      expect(alerts).toHaveLength(2)
      for (const alert of alerts) expect(alert.style.color).toBe('var(--color-danger)')

      const caption = screen.getByLabelText('Caption')
      expect(caption).toHaveAttribute('aria-invalid', 'true')
      expect(caption).toHaveAccessibleDescription('Write the setup.')
      // The error is no longer part of the caption's label text.
      expect(caption.closest('label')).not.toHaveTextContent('Write the setup.')

      const add = screen.getByRole('button', { name: /^add/i })
      expect(add).toHaveAccessibleDescription('Add a file.')
    })
  }
})
