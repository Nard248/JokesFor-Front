import { describe, it, expect } from 'vitest'
import { uploadErrorMessage } from './uploadError'

const FALLBACK = 'Upload failed — check the file and try again.'
const err = (status: number | undefined, data: unknown) => ({ response: { status, data } })

describe('uploadErrorMessage (SWARM-027)', () => {
  it('shows the server reason from a 400', () => {
    expect(uploadErrorMessage(err(400, { file: ['Not a valid media file.'] }), FALLBACK)).toBe('Not a valid media file.')
    expect(uploadErrorMessage(err(400, { detail: 'Too long.' }), FALLBACK)).toBe('Too long.')
  })

  it('never shows a 5xx body verbatim, even a JSON detail', () => {
    expect(
      uploadErrorMessage(err(500, { detail: 'Traceback (most recent call last): ...' }), FALLBACK),
    ).toBe(FALLBACK)
  })

  it('falls back on a network failure or an HTML body', () => {
    expect(uploadErrorMessage(new Error('Network Error'), FALLBACK)).toBe(FALLBACK)
    expect(uploadErrorMessage(err(400, '<html>'), FALLBACK)).toBe(FALLBACK)
  })
})
