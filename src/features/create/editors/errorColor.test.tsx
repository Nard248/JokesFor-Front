import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { OneLinerEditor } from './OneLinerEditor'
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
