import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ToastContext } from '@/components/ui/toast'
import type { Joke } from '@/lib/api'
import { mockAuthors } from '@/lib/mock-data'
import { JokeCard } from './JokeCard'
import { jokeShareUrl } from '@/lib/seo/constants'

function makeJoke(id: number): Joke {
  return {
    id,
    text: 'Why did the scarecrow win an award? He was outstanding in his field.',
    setup: null,
    punchline: null,
    format: { id: 1, name: 'One-Liner', slug: 'one_liner' },
    age_rating: { id: 1, name: 'Family', slug: 'family_friendly', min_age: 0 },
    tones: [{ id: 1, name: 'Punny', slug: 'punny' }],
    context_tags: [],
    culture_tags: [],
    language: { id: 1, name: 'English', code: 'en' },
    source: 'community',
    share_image_url: null,
    created_at: '2026-01-01T00:00:00Z',
  } as unknown as Joke
}

describe('JokeCard', () => {
  it('renders the joke text and its tone badge', () => {
    render(<JokeCard joke={makeJoke(3)} />)
    expect(screen.getByText(/outstanding in his field/i)).toBeDefined()
    expect(screen.getByText('Punny')).toBeDefined()
  })

  it('never renders a fabricated @handle byline (Joke payload carries no author)', () => {
    // The old card derived a fake author from mockAuthors[joke.id % N] and always
    // rendered an invented @handle + avatar on real jokes. Verify no id produces
    // any '@'-prefixed handle text.
    for (const id of [1, 2, 3, 7, 42]) {
      const { unmount } = render(<JokeCard joke={makeJoke(id)} />)
      expect(screen.queryByText(/^@/)).toBeNull()
      unmount()
    }
  })

  it('does not surface any of the seeded mock author usernames', () => {
    render(<JokeCard joke={makeJoke(3)} />)
    for (const author of Object.values(mockAuthors)) {
      expect(screen.queryByText(author.username)).toBeNull()
    }
  })
})

describe('JokeCard actions (A11Y-007, UXR-010)', () => {
  const originalShare = Object.getOwnPropertyDescriptor(navigator, 'share')
  const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

  function setNavigator(prop: 'share' | 'clipboard', value: unknown) {
    Object.defineProperty(navigator, prop, { value, configurable: true, writable: true })
  }

  afterEach(() => {
    if (originalShare) Object.defineProperty(navigator, 'share', originalShare)
    else delete (navigator as unknown as Record<string, unknown>).share
    if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard)
    else delete (navigator as unknown as Record<string, unknown>).clipboard
  })

  function renderWithToast(id = 3) {
    const toast = vi.fn()
    render(
      <ToastContext.Provider value={{ toast }}>
        <JokeCard joke={makeJoke(id)} />
      </ToastContext.Provider>,
    )
    return toast
  }

  it('gives both icon buttons an accessible name', () => {
    render(<JokeCard joke={makeJoke(3)} />)
    expect(screen.getByRole('button', { name: 'Copy joke' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Share joke' })).toBeDefined()
    // No nameless buttons anywhere on the card.
    for (const btn of screen.getAllByRole('button')) {
      expect(btn.getAttribute('aria-label') || btn.textContent?.trim()).toBeTruthy()
    }
  })

  it('Share without a native share sheet copies the share link and toasts "Link copied"', async () => {
    setNavigator('share', undefined)
    const writeText = vi.fn().mockResolvedValue(undefined)
    setNavigator('clipboard', { writeText })
    const toast = renderWithToast(42)

    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringMatching(/^Link copied/), variant: 'success' }),
      )
    })
    expect(writeText).toHaveBeenCalledWith(jokeShareUrl(42))
  })

  it('Share uses the native share sheet when the browser has one, with no copy fallback', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    setNavigator('share', share)
    const writeText = vi.fn().mockResolvedValue(undefined)
    setNavigator('clipboard', { writeText })
    const toast = renderWithToast(42)

    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))

    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: jokeShareUrl(42) })))
    expect(writeText).not.toHaveBeenCalled()
    expect(toast).not.toHaveBeenCalled()
  })

  it('Share stays quiet when the user dismisses the native share sheet', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('cancelled'), { name: 'AbortError' }))
    setNavigator('share', share)
    const writeText = vi.fn().mockResolvedValue(undefined)
    setNavigator('clipboard', { writeText })
    const toast = renderWithToast(42)

    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))

    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(writeText).not.toHaveBeenCalled()
    expect(toast).not.toHaveBeenCalled()
  })

  it('Share falls back to copying when the native share sheet fails for another reason', async () => {
    setNavigator('share', vi.fn().mockRejectedValue(Object.assign(new Error('nope'), { name: 'NotAllowedError' })))
    const writeText = vi.fn().mockResolvedValue(undefined)
    setNavigator('clipboard', { writeText })
    const toast = renderWithToast(42)

    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(jokeShareUrl(42)))
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/^Link copied/) })),
    )
  })

  it('Share shows an error toast when the link cannot be copied', async () => {
    setNavigator('share', undefined)
    setNavigator('clipboard', { writeText: vi.fn().mockRejectedValue(new Error('denied')) })
    const toast = renderWithToast(42)

    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: "Couldn't copy the link.", variant: 'error' })),
    )
  })

  it('Copy copies the joke text and confirms with a toast', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setNavigator('clipboard', { writeText })
    const toast = renderWithToast(3)

    fireEvent.click(screen.getByRole('button', { name: 'Copy joke' }))

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: 'Copied to clipboard.', variant: 'success' })),
    )
    expect(writeText).toHaveBeenCalledWith(makeJoke(3).text)
  })
})
