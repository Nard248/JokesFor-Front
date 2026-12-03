/**
 * Regression (UXR-002 / QA-008 / SWARM-004): Explore, Search and "More like
 * this" wrap FlowJokeCard in a detail <Link>. Tapping a card control (react,
 * Save, Share) or the reveal/advance zone used to follow that Link and throw
 * the reader off the list. Here the real card renders inside a real Link.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, Link, useLocation } from 'react-router'
import { ToastProvider } from '@/components/ui/toast-provider'
import type { FlowJokeData } from './FlowJokeCard'

const isAuthenticatedMock = vi.fn<() => boolean>(() => true)
vi.mock('@/features/auth', () => ({
  useAuth: () => ({ isAuthenticated: isAuthenticatedMock(), user: null }),
}))

const reactMutate = vi.fn()
const reactions: { data: unknown } = { data: undefined }
const useReactionsCalls: unknown[][] = []
vi.mock('@/features/reactions', () => ({
  useReactions: (...args: unknown[]) => {
    useReactionsCalls.push(args)
    return reactions
  },
  useReactToJoke: () => ({ mutate: reactMutate }),
}))

const saveMutate = vi.fn()
const unsaveMutate = vi.fn()
const savedIndex: { data: Record<number, number> | undefined } = { data: undefined }
vi.mock('@/features/saved-jokes', () => ({
  useSaveJoke: () => ({ mutate: saveMutate }),
  useUnsaveJoke: () => ({ mutate: unsaveMutate }),
  useSavedJokeIndex: () => savedIndex,
}))

const recordShare = vi.fn()
vi.mock('@/features/telemetry', () => ({
  useImpression: () => ({ current: null }),
  useDwell: () => ({ current: null }),
  recordShare: (...a: unknown[]) => recordShare(...a),
}))
vi.mock('@/lib/telemetry', () => ({ trackReveal: vi.fn() }))

import { FlowJokeCard } from './FlowJokeCard'

const setupJoke: FlowJokeData = {
  id: 42,
  fmt: 'setup',
  setup: 'Why did the scarecrow win an award?',
  punch: 'He was outstanding in his field.',
}

const knockJoke: FlowJokeData = {
  id: 43,
  fmt: 'knock',
  lines: ['Knock knock.', "Who's there?", 'Lettuce.', 'Lettuce who?', "Lettuce in, it's cold!"],
}

const videoJoke: FlowJokeData = {
  id: 45,
  fmt: 'video',
  setup: 'A dog skateboarding',
  media: [{ kind: 'video', url: 'https://cdn.example.com/dog.mp4', poster_url: 'https://cdn.example.com/dog.jpg', width: 1280, height: 720 }],
}

const onelinerJoke: FlowJokeData = { id: 44, fmt: 'oneliner', text: 'I used to be a banker but I lost interest.' }

function Where() {
  const loc = useLocation()
  return <output data-testid="where">{loc.pathname}</output>
}

function renderInLink(joke: FlowJokeData) {
  return render(
    <ToastProvider>
    <MemoryRouter initialEntries={['/explore']}>
      <Routes>
        <Route
          path="/explore"
          element={
            <Link to={`/jokes/${joke.id}?source=explore`}>
              <FlowJokeCard joke={joke} source="explore" />
            </Link>
          }
        />
        <Route path="/jokes/:id" element={<p>Detail page</p>} />
      </Routes>
      <Where />
    </MemoryRouter>
    </ToastProvider>,
  )
}

const where = () => screen.getByTestId('where').textContent

beforeEach(() => {
  vi.clearAllMocks()
  isAuthenticatedMock.mockReturnValue(true)
  savedIndex.data = undefined
  reactions.data = undefined
  saveMutate.mockReset()
  unsaveMutate.mockReset()
})

describe('FlowJokeCard inside a detail Link — controls never navigate', () => {
  it.each(['LOL', 'Dying', 'Hmm', 'Eyeroll'])('reacting with %s keeps the location', (name) => {
    renderInLink(setupJoke)
    // fireEvent returns false when the click's default (the native <a> follow) was cancelled.
    expect(fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name}`) }))).toBe(false)
    expect(where()).toBe('/explore')
    expect(reactMutate).toHaveBeenCalled()
  })

  it('Save keeps the location', () => {
    renderInLink(setupJoke)
    expect(fireEvent.click(screen.getByRole('button', { name: 'Save' }))).toBe(false)
    expect(where()).toBe('/explore')
    expect(saveMutate).toHaveBeenCalled()
  })

  it('Share keeps the location', () => {
    renderInLink(setupJoke)
    expect(fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))).toBe(false)
    expect(where()).toBe('/explore')
  })

  it('the first body tap on a setup joke reveals without navigating; the next tap opens the joke', () => {
    renderInLink(setupJoke)
    fireEvent.click(screen.getByText('Why did the scarecrow win an award?'))
    expect(where()).toBe('/explore')
    expect(screen.queryByText(/tap to reveal punchline/i)).toBeNull()

    fireEvent.click(screen.getByText('Why did the scarecrow win an award?'))
    expect(where()).toBe('/jokes/42')
  })

  it('knock-knock taps advance line by line without navigating, then open the joke', () => {
    renderInLink(knockJoke)
    for (let step = 1; step < knockJoke.lines!.length; step++) {
      fireEvent.click(screen.getByText('Knock knock.'))
      expect(where()).toBe('/explore')
    }
    expect(screen.getByText("Lettuce in, it's cold!")).toBeInTheDocument()
    fireEvent.click(screen.getByText('Knock knock.'))
    expect(where()).toBe('/jokes/43')
  })

  it('a tap on a revealed video player plays it instead of opening the joke', () => {
    renderInLink(videoJoke)
    fireEvent.click(screen.getByText('A dog skateboarding'))
    const player = screen.getByTestId('video-player')
    expect(fireEvent.click(player)).toBe(false)
    expect(where()).toBe('/explore')
    // The rest of the revealed card still opens the joke.
    fireEvent.click(screen.getByText('A dog skateboarding'))
    expect(where()).toBe('/jokes/45')
  })

  it('a non-interactive format keeps its tap-to-open behaviour', () => {
    renderInLink(onelinerJoke)
    fireEvent.click(screen.getByText('I used to be a banker but I lost interest.'))
    expect(where()).toBe('/jokes/44')
  })
})

describe('FlowJokeCard signed out — engagement opens the sign-up prompt (UXR-001)', () => {
  beforeEach(() => isAuthenticatedMock.mockReturnValue(false))

  it('Save opens the prompt, sends no request and keeps the location', () => {
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('dialog', { name: 'Sign up to save jokes' })).toBeInTheDocument()
    expect(saveMutate).not.toHaveBeenCalled()
    expect(where()).toBe('/explore')
  })

  it('a reaction opens the prompt and sends no request', () => {
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: /^LOL/ }))
    expect(screen.getByRole('dialog', { name: 'Sign up to react' })).toBeInTheDocument()
    expect(reactMutate).not.toHaveBeenCalled()
  })

  it('dismissing the prompt does not open the joke behind it', () => {
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(where()).toBe('/explore')
  })

  it('"Create free account" goes to registration with a way back', () => {
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('link', { name: 'Create free account' })).toHaveAttribute(
      'href',
      `/register?returnTo=${encodeURIComponent('/explore')}`,
    )
  })
})

describe('FlowJokeCard saved state is server-backed (UXR-003)', () => {
  it('shows Saved for a joke in the saved index', () => {
    savedIndex.data = { 42: 900 }
    renderInLink(setupJoke)
    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('tapping Saved removes the saved row and says so', () => {
    savedIndex.data = { 42: 900 }
    unsaveMutate.mockImplementation((_id: number, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.())
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
    expect(unsaveMutate).toHaveBeenCalledWith(900, expect.anything())
    expect(saveMutate).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Removed from Saved.')).toBeInTheDocument()
    expect(where()).toBe('/explore')
  })

  it('a failed save reverts and shows an error', () => {
    saveMutate.mockImplementation((_v: unknown, opts?: { onError?: () => void }) => opts?.onError?.())
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText("Couldn't save that joke. Please try again.")).toBeInTheDocument()
  })

  // r1a v2: a tap on Saved while the save POST was still in flight was
  // silently dropped, so the reader's unsave was lost.
  it('an unsave tapped while the save is in flight is sent once the save answers', () => {
    let answerSave: ((row: { id: number }) => void) | undefined
    saveMutate.mockImplementation((_v: unknown, opts?: { onSuccess?: (row: { id: number }) => void }) => {
      answerSave = opts?.onSuccess
    })
    unsaveMutate.mockImplementation((_id: number, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.())
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
    // Feedback at once, no request yet: the row id is still unknown.
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-pressed', 'false')
    expect(unsaveMutate).not.toHaveBeenCalled()

    act(() => answerSave?.({ id: 777 }))
    expect(unsaveMutate).toHaveBeenCalledWith(777, expect.anything())
    expect(saveMutate).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText('Removed from Saved.')).toBeInTheDocument()
  })

  it('save, unsave, save again while in flight keeps the joke saved with one request', () => {
    let answerSave: ((row: { id: number }) => void) | undefined
    saveMutate.mockImplementation((_v: unknown, opts?: { onSuccess?: (row: { id: number }) => void }) => {
      answerSave = opts?.onSuccess
    })
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: 'Saved' })).toHaveAttribute('aria-pressed', 'true')
    act(() => answerSave?.({ id: 778 }))
    expect(saveMutate).toHaveBeenCalledTimes(1)
    expect(unsaveMutate).not.toHaveBeenCalled()
  })

  it('a save in flight shows Saved straight away', () => {
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('button', { name: 'Saved' })).toBeInTheDocument()
  })
})

describe('FlowJokeCard Share gives feedback (UXR-010 / QA-021)', () => {
  const nav = navigator as unknown as { share?: unknown; clipboard?: unknown }
  const original = { share: nav.share, clipboard: nav.clipboard }

  function stub(share: unknown, writeText: unknown) {
    Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true })
    Object.defineProperty(navigator, 'clipboard', { value: writeText ? { writeText } : undefined, configurable: true, writable: true })
  }

  afterEach(() => stub(original.share, (original.clipboard as { writeText?: unknown } | undefined)?.writeText))

  it('copies the joke link and says "Link copied" when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    stub(undefined, writeText)
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))
    expect(await screen.findByText('Link copied to clipboard.')).toBeInTheDocument()
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/jokes\/42\/share\/$/))
    expect(recordShare).toHaveBeenCalledWith(42, 'copy')
    expect(where()).toBe('/explore')
  })

  it('uses the native share sheet when there is one', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const writeText = vi.fn()
    stub(share, writeText)
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))
    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: expect.stringMatching(/\/jokes\/42\/share\/$/) })))
    expect(writeText).not.toHaveBeenCalled()
    expect(recordShare).toHaveBeenCalledWith(42, 'other')
  })

  it('stays quiet when the reader closes the share sheet', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('cancelled'), { name: 'AbortError' }))
    const writeText = vi.fn()
    stub(share, writeText)
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))
    await waitFor(() => expect(share).toHaveBeenCalled())
    expect(writeText).not.toHaveBeenCalled()
    expect(screen.queryByText(/couldn't copy/i)).toBeNull()
  })

  it('shows an error when the link cannot be copied', async () => {
    stub(undefined, vi.fn().mockRejectedValue(new Error('denied')))
    renderInLink(setupJoke)
    fireEvent.click(screen.getByRole('button', { name: 'Share joke' }))
    expect(await screen.findByText("Couldn't copy the link.")).toBeInTheDocument()
  })
})

describe('FlowJokeCard reaction names (A11Y-016)', () => {
  it('include the visible count', () => {
    reactions.data = { counts: { lol: 3, crying: 0, hmm: 1200, eyeroll: 0 }, my_reaction: null }
    renderInLink(setupJoke)
    expect(screen.getByRole('button', { name: 'LOL, 3' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hmm, 1.2K' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dying' })).toBeInTheDocument()
  })
})

describe('FlowJokeCard header (COPY-009)', () => {
  it('names a theme and an identical category once', () => {
    renderInLink({ ...onelinerJoke, themeLabel: 'Puns', catLabel: 'puns' })
    expect(screen.getAllByText(/^puns$/i)).toHaveLength(1)
  })

  it('keeps distinct theme and category', () => {
    renderInLink({ ...onelinerJoke, themeLabel: 'Office', catLabel: 'Puns' })
    expect(screen.getByText('Office')).toBeInTheDocument()
    expect(screen.getByText('Puns')).toBeInTheDocument()
  })
})

describe('FlowJokeCard touch targets (MOB-006)', () => {
  it('Save and Share carry the 44px touch hit area', () => {
    renderInLink(setupJoke)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveClass('tap44')
    expect(screen.getByRole('button', { name: 'Share joke' })).toHaveClass('tap44')
  })
})

describe('FlowJokeCard — reaction state on mount (WP-25 r1b: pack reactions after reload)', () => {
  const renderCard = (props: { loadReactions?: boolean }) =>
    render(
      <ToastProvider>
        <MemoryRouter>
          <FlowJokeCard joke={setupJoke} {...props} />
        </MemoryRouter>
      </ToastProvider>,
    )

  beforeEach(() => {
    useReactionsCalls.length = 0
  })

  it('a pack card (loadReactions) fetches the signed-in reader\'s reaction on mount', () => {
    isAuthenticatedMock.mockReturnValue(true)
    renderCard({ loadReactions: true })
    expect(useReactionsCalls.at(-1)).toEqual([42, true])
  })

  it('feed cards stay lazy, and a signed-out reader never fetches', () => {
    isAuthenticatedMock.mockReturnValue(true)
    renderCard({})
    expect(useReactionsCalls.at(-1)).toEqual([42, false])
    isAuthenticatedMock.mockReturnValue(false)
    renderCard({ loadReactions: true })
    expect(useReactionsCalls.at(-1)).toEqual([42, false])
  })
})
