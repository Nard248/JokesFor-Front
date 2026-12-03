/**
 * Signed-in home (/flow-canvas) regressions from the 2026-12-02 overnight pass
 * (WP-07). Every data hook is mocked; each test sets only what it needs.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

const m = vi.hoisted(() => ({
  user: {} as Record<string, unknown>,
  identity: undefined as unknown,
  today: {} as Record<string, unknown>,
  roll: vi.fn(),
  featuredPack: undefined as unknown,
  inProgress: undefined as unknown,
  jokesters: undefined as unknown,
  streak: {} as Record<string, unknown>,
  taste: undefined as unknown,
  forYou: {} as Record<string, unknown>,
  tomorrow: {} as Record<string, unknown>,
}))

vi.mock('@/features/auth', () => ({ useAuth: () => ({ user: m.user }) }))
vi.mock('@/features/profile', () => ({ usePublicIdentity: () => ({ data: m.identity }) }))
vi.mock('@/components/FlowAppShell', () => ({ FlowAppShell: ({ children }: { children: ReactNode }) => <>{children}</> }))
vi.mock('@/features/insights', () => ({ useTodayAugmented: () => m.today, useTomorrowTeaser: () => m.tomorrow, useTasteProfile: () => ({ data: m.taste }) }))
vi.mock('@/features/streak', () => ({ useStreak: () => m.streak }))
vi.mock('@/features/mystery-box', () => ({ useRollMysteryBox: () => ({ mutate: m.roll, isPending: false }) }))
vi.mock('@/features/packs', () => ({ useFeaturedPack: () => ({ data: m.featuredPack }), usePacksInProgress: () => ({ data: m.inProgress }) }))
vi.mock('@/features/jokes', () => ({ useJokeSearch: () => m.forYou }))
vi.mock('@/features/saved-jokes', () => ({ useSaveJoke: () => ({ mutate: vi.fn() }) }))
vi.mock('@/features/daily-joke', () => ({ useDailyJokeHistory: () => ({}) }))
vi.mock('@/lib/telemetry', async (orig) => ({ ...(await orig<typeof import('@/lib/telemetry')>()), trackReveal: vi.fn() }))
vi.mock('@/features/trending', () => ({ useTopJokesters: () => ({ data: m.jokesters }) }))

import { FlowCanvasPage } from './FlowCanvasPage'

const newStudent = { first_name: '', username: 'ani.karapetyan.2026@overnight.invalid', email: 'ani.karapetyan.2026@overnight.invalid' }

function Where() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname + location.search}</div>
}

function renderHome() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/flow-canvas']}>
        <Routes>
          <Route path="/flow-canvas" element={<FlowCanvasPage />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  m.user = newStudent
  m.identity = undefined
  m.today = {}
  m.roll = vi.fn()
  m.featuredPack = undefined
  m.inProgress = undefined
  m.jokesters = undefined
  m.streak = {}
  m.tomorrow = {}
  m.taste = undefined
})

describe('home greeting (VIS-001)', () => {
  it('greets a new student by their chosen display name, never by email', () => {
    m.identity = { display_name: 'Ani', handle: null, name: 'Ani', username: '@user7' }
    renderHome()
    const greeting = screen.getByText(/^Good (morning|afternoon|evening),/).closest('h1, h2')!
    expect(greeting.textContent).toContain('Ani.')
    expect(greeting.textContent).not.toContain('@')
  })

  it('omits the name instead of showing the email-shaped username', () => {
    m.identity = { display_name: '', handle: null, name: 'user_7', username: '@user7' }
    const { container } = renderHome()
    expect(container.textContent).not.toContain('@overnight.invalid')
    expect(screen.getByText(/^Good$/, { selector: 'h1, h2' }).textContent).toMatch(/^Good (morning|afternoon|evening)\.$/)
  })

  it('lets a long name wrap instead of widening the page', () => {
    m.identity = { display_name: 'Anahit-Karapetyan-Sargsyan-Hovhannisyan', handle: null, name: '', username: '' }
    renderHome()
    const greeting = screen.getByText(/^Good (morning|afternoon|evening),/).closest('h1, h2') as HTMLElement
    expect(greeting.style.overflowWrap).toBe('anywhere')
    expect((greeting.parentElement as HTMLElement).style.minWidth).toMatch(/^0(px)?$/)
  })
})

describe('home quick actions (QA-009, COPY-007)', () => {
  it('"See more in Explore" is a 44px touch target (3.2)', () => {
    renderHome()
    expect(screen.getByRole('link', { name: /See more in Explore/ }).style.minHeight).toBe('44px')
  })

  it('the hero Mystery box button rolls and opens the joke it lands on', () => {
    m.roll.mockImplementation((_: unknown, opts: { onSuccess: (d: unknown) => void }) => opts.onSuccess({ joke: { id: 4242 } }))
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: /mystery box/i }))
    expect(m.roll).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('location').textContent).toBe('/jokes/4242?source=mystery')
  })

  it('shows no dead Yesterday, Skip, Save list or taste-profile buttons', () => {
    m.featuredPack = { slug: 'office-banter-tuesday', title: 'Office banter Tuesday', description: 'Desk jokes.', jokes: [] }
    m.inProgress = [{ slug: 'office-banter-tuesday', title: 'Office banter Tuesday', joke_count: 5, user_progress: { last_read_entry: 2, total_entries: 5 } }]
    renderHome()
    // The pack sections did render…
    expect(screen.getByRole('link', { name: /continue/i })).toHaveAttribute('href', '/packs/office-banter-tuesday')
    // …and call the weekly object a pack.
    expect(screen.getByRole('link', { name: /read pack/i })).toHaveAttribute('href', '/packs/office-banter-tuesday')
    expect(screen.queryByRole('link', { name: /read collection/i })).toBeNull()
    for (const label of [/yesterday/i, /^skip$/i, /save list/i, /taste profile/i]) {
      expect(screen.queryByRole('button', { name: label })).toBeNull()
    }
  })
})

describe('top jokesters (UXR-014)', () => {
  it('each row links to the creator profile', () => {
    // Shape the trending adapter returns (topJokesterFromDTO).
    m.jokesters = [
      { id: 3450, name: 'Maya Okafor', punchlineCount: 12, rank: 1 },
      { id: 3451, name: 'Theo Lark', punchlineCount: 4, rank: 2 },
    ]
    renderHome()
    expect(screen.getByRole('link', { name: /maya okafor/i })).toHaveAttribute('href', '/creators/3450')
    expect(screen.getByRole('link', { name: /theo lark/i })).toHaveAttribute('href', '/creators/3451')
  })
})

describe('home copy (COPY-016, VIS-017)', () => {
  it('pluralises the longest streak', () => {
    m.streak = { data: { current_count: 1, longest_count: 1, streak_at_risk_today: false, last_14_days: [] } }
    renderHome()
    expect(screen.getByText('1 day.')).toBeInTheDocument()
    expect(screen.queryByText(/1 days/)).toBeNull()
  })

  it('counts the real jokester rows, hides the empty subtitle and uses "jokes"', () => {
    m.jokesters = [
      { id: 1, name: 'Maya Okafor', punchlineCount: 16, rank: 1 },
      { id: 2, name: 'Theo Lark', punchlineCount: 1, rank: 2 },
    ]
    renderHome()
    expect(screen.getByText('The two carrying us.')).toBeInTheDocument()
    const maya = screen.getByRole('link', { name: /maya okafor/i }).textContent ?? ''
    const theo = screen.getByRole('link', { name: /theo lark/i }).textContent ?? ''
    for (const row of [maya, theo]) {
      expect(row).not.toContain('—')
      expect(row).not.toMatch(/punchlines/i)
    }
    expect(maya).toContain('16jokes')
    expect(theo).toMatch(/1joke$/)
  })
})

describe('home loading states (VIS-007)', () => {
  it('shows skeletons, not false zeros, while the joke and streak load', () => {
    m.today = { isLoading: true }
    m.streak = { isLoading: true }
    const { container } = renderHome()
    expect(screen.getByTestId('jotd-skeleton')).toBeInTheDocument()
    expect(screen.getByTestId('streak-skeleton')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/brewing — check back/)
    expect(container.textContent).not.toMatch(/0 days/)
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: /^Share$/ })).toBeDisabled()
  })

  it("shows a skeleton for tomorrow's teaser while it loads, not the 'brewing' empty copy", () => {
    m.tomorrow = { isLoading: true }
    const { container } = renderHome()
    expect(screen.getByRole('status', { name: "Loading tomorrow's joke" })).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/Tomorrow's joke is brewing/)
  })

  it('enables Save and Share once the joke exists', () => {
    m.today = { data: { joke: { id: 7, text: 'A joke.', format: { slug: 'oneliner', name: 'One-liner' } } } }
    renderHome()
    expect(screen.getByRole('button', { name: /^Save$/ })).toBeEnabled()
    expect(screen.getByRole('button', { name: /^Share$/ })).toBeEnabled()
  })
})

describe('joke of the day layering (VIS-018)', () => {
  it('paints the joke above the decorative glow', () => {
    m.today = { data: { joke: { id: 7, text: 'A rather long joke of the day.', format: { slug: 'oneliner', name: 'One-liner' } } } }
    renderHome()
    const glow = screen.getByTestId('jotd-glow')
    const content = screen.getByTestId('jotd-content')
    expect(glow.style.zIndex).toBe('0')
    expect(glow.style.pointerEvents).toBe('none')
    expect(content.style.position).toBe('relative')
    expect(content.style.zIndex).toBe('1')
    expect(content.textContent).toContain('A rather long joke of the day.')
  })
})

describe('media joke of the day (A11Y-001)', () => {
  it.each(['image', 'video', 'audio'] as const)('the %s punchline reveal is a keyboard-operable button', (kind) => {
    m.today = {
      data: {
        joke: {
          id: 11474, setup: 'What did the speaker say?', punchline: null, text: '',
          format: { slug: kind, name: kind },
          media: [{ kind, url: kind === 'image' ? '/m/a.webp' : null, poster_url: kind === 'video' ? '/m/p.webp' : null, width: 640, height: 480 }],
        },
      },
    }
    renderHome()
    const reveal = screen.getByRole('button', { name: 'Reveal punchline' })
    expect(reveal.tagName).toBe('BUTTON')
    expect(reveal).toHaveAttribute('type', 'button')
    expect(reveal.className).toContain('punch-blur')
    fireEvent.click(reveal)
    // Revealed: the media stays, the (now pointless) button goes away.
    expect(screen.queryByRole('button', { name: 'Reveal punchline' })).toBeNull()
    expect(document.querySelector('.punch-blur.is-revealed')).not.toBeNull()
  })
})

// r1a v2: after Enter on 'Reveal punchline' the button was removed and focus
// fell to <body>, so the next Tab restarted from the top of the page.
describe('reveal keeps keyboard focus in place', () => {
  it('a keyboard reveal of a media punchline moves focus to the revealed media', () => {
    m.today = {
      data: {
        joke: {
          id: 11475, setup: 'Watch this', punchline: null, text: '',
          format: { slug: 'video', name: 'Video' },
          media: [{ kind: 'video', url: null, poster_url: '/m/p.webp', width: 640, height: 480 }],
        },
      },
    }
    renderHome()
    const reveal = screen.getByRole('button', { name: 'Reveal punchline' })
    reveal.focus()
    fireEvent.click(reveal)
    const revealed = document.querySelector('.punch-blur.is-revealed') as HTMLElement
    expect(revealed).toHaveFocus()
  })

  it('a keyboard reveal of a setup/punchline joke moves focus to the punchline', async () => {
    m.today = {
      data: {
        joke: {
          id: 7, setup: 'Why did the scarecrow win?', punchline: 'Outstanding in his field.', text: '',
          format: { slug: 'setup', name: 'Setup → Punchline' },
        },
      },
    }
    renderHome()
    const reveal = screen.getByRole('button', { name: /Reveal punchline/ })
    reveal.focus()
    fireEvent.click(reveal)
    await waitFor(() => expect(screen.getByText('Outstanding in his field.')).toHaveFocus())
  })
})

// r1a v2: a revealed audio/video punchline on home was a music-note tile or
// poster with no player and no way on.
describe('revealed media punchline on home is not a dead end', () => {
  it.each([['audio', 'Listen to the punchline'], ['video', 'Watch the punchline']] as const)(
    'a revealed %s punchline links to the joke page that plays it', (kind, label) => {
      m.today = {
        data: {
          joke: {
            id: 11474, setup: 'What did the speaker say?', punchline: null, text: '',
            format: { slug: kind, name: kind },
            media: [{ kind, url: null, poster_url: kind === 'video' ? '/m/p.webp' : null, width: 640, height: 480 }],
          },
        },
      }
      renderHome()
      expect(screen.queryByRole('link', { name: label })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Reveal punchline' }))
      expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', '/jokes/11474')
    },
  )
})

// r1a v2: at 320px the editors' quote (minWidth 280) ran 5px past the viewport.
// COPY-009 (r1a v2): the pill cloud lists categories too, so it is not
// labelled 'Themes'.
describe('taste pills heading', () => {
  it('does not call categories themes', () => {
    m.taste = {
      top_themes: [{ label: 'Work', count: 2 }],
      top_categories: [{ label: 'Nerd', count: 3 }],
      top_formats: [],
      jokes_read: 9, jokes_saved: 1, peak_read_hour: null, top_vibe: null, daily_reads_28d: [],
    }
    const { container } = renderHome()
    expect(container.textContent).toMatch(/What you laugh at most/i)
    expect(container.textContent).not.toMatch(/Themes you laugh at most/i)
  })
})

describe('editors quote reflows at 320px', () => {
  it('never asks for more than the card width', () => {
    renderHome()
    expect(screen.getByTestId('brand-quote').style.minWidth).toBe('min(280px, 100%)')
  })
})

describe('streak rail cells (A11Y-009)', () => {
  it('labels each day with its date and status and marks frozen days with an icon', () => {
    m.streak = {
      data: {
        current_count: 2, longest_count: 3, streak_at_risk_today: false,
        last_14_days: [
          { date: '2026-12-01', status: 'read' },
          { date: '2026-12-02', status: 'frozen' },
          { date: '2026-12-03', status: 'pending' },
        ],
      },
    }
    renderHome()
    const group = screen.getByRole('group', { name: 'Last 3 days' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Dec 1: read' })).toBeInTheDocument()
    const frozen = screen.getByRole('img', { name: 'Dec 2: frozen (streak freeze used)' })
    // Non-colour cue: the frozen day carries a (decorative) snowflake glyph.
    expect(frozen.querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('img', { name: 'Dec 3: not read yet' }).querySelector('svg')).toBeNull()
  })
})

describe('home loading is not an empty state (VIS-007)', () => {
  it('shows placeholders, not "still learning your taste", while the picks load', () => {
    m.forYou = { isLoading: true }
    renderHome()
    expect(screen.getByTestId('for-you-loading')).toBeInTheDocument()
    expect(screen.queryByText(/still learning your taste/)).toBeNull()
    m.forYou = {}
  })

  it('shows the still-learning message once loading finished with no picks', () => {
    m.forYou = { isLoading: false, data: { results: [] } }
    renderHome()
    expect(screen.getByText(/still learning your taste/)).toBeInTheDocument()
    m.forYou = {}
  })

  it('never shows "Format: TBD" in the next-joke teaser', () => {
    m.tomorrow = { data: undefined }
    renderHome()
    expect(screen.queryByText(/TBD/)).toBeNull()
    m.tomorrow = {}
  })
})

describe('taste pills (COPY-009)', () => {
  it('shows a label once even when a theme and a category share it', () => {
    m.taste = {
      top_themes: [{ label: 'Puns', count: 3 }, { label: 'Work', count: 2 }],
      top_categories: [{ label: 'Puns', count: 3 }, { label: 'Dad jokes', count: 1 }],
      top_formats: [{ label: 'One-liner', count: 4 }],
      jokes_read: 9, jokes_saved: 1, peak_read_hour: null, top_vibe: null, daily_reads_28d: [],
    }
    renderHome()
    expect(screen.getAllByText('Puns')).toHaveLength(1)
    for (const label of ['Work', 'Dad jokes']) expect(screen.getByText(label)).toBeInTheDocument()
  })

  it('shows formats on their own line, not among the theme pills', () => {
    m.taste = {
      top_themes: [{ label: 'Work', count: 2 }],
      top_categories: [{ label: 'Dad jokes', count: 1 }],
      top_formats: [{ label: 'Setup → Punchline', count: 24 }, { label: 'Video', count: 7 }],
      jokes_read: 9, jokes_saved: 1, peak_read_hour: null, top_vibe: null, daily_reads_28d: [],
    }
    renderHome()
    expect(screen.queryByText('Setup → Punchline')).toBeNull()
    expect(screen.getByTestId('favourite-formats').textContent).toBe('Favorite formats: Setup → Punchline (24) · Video (7)')
  })
})

describe('home headings (A11Y-014)', () => {
  it('the greeting is the single h1 and section headings follow in order', () => {
    m.identity = { display_name: 'Ani', handle: null, name: 'Ani', username: '@user7' }
    m.jokesters = [{ id: 1, name: 'Maya Okafor', punchlineCount: 16, rank: 1 }]
    renderHome()
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toMatch(/^Good (morning|afternoon|evening), Ani\.$/)
    expect(screen.getByRole('heading', { level: 2, name: /three you'll probably save/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 3, name: /carrying us/i })).toBeInTheDocument()
  })
})

describe('home page title (A11Y-014)', () => {
  it('is specific, not the generic site title', async () => {
    renderHome()
    await waitFor(() => expect(document.title).toBe('Today · JokesFor'))
  })
})

describe('home dateline (COPY-017)', () => {
  it("uses the joke of the day's issue date, so it agrees with the joke and the archive", () => {
    m.today = { data: { date: '2026-12-02', issue_label: 'Vol. I · No. 042', joke: { id: 7, text: 'A joke.', format: { slug: 'oneliner', name: 'One-liner' } } } }
    renderHome()
    expect(screen.getByText(/Wednesday, Dec 2 · Vol\. I · No\. 042/)).toBeInTheDocument()
  })
})
