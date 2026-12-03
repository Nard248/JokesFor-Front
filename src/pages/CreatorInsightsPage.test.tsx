import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { CreatorInsights } from '@/lib/api'

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))

vi.mock('@/features/creator-studio/useCreatorPlan', () => ({
  useCreatorPlan: () => ({
    isPro: false,
    features: { creator_content_explorer: false, creator_exports: false, creator_community_insights: false },
    isLoading: false,
    isError: false,
  }),
}))

const mockUseCreatorInsights = vi.fn()

// Desktop by default (matches the hook's jsdom default); phone tests flip it.
const breakpoint = { isMobile: false, isTablet: false, isDesktop: true, width: 1440 }
vi.mock('@/hooks/useBreakpoint', () => ({ useBreakpoint: () => breakpoint }))

vi.mock('@/features/creator-insights', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/creator-insights')>()
  return {
    ...original,
    useCreatorInsights: (period?: string) => mockUseCreatorInsights(period),
  }
})

import { CreatorInsightsPage } from './CreatorInsightsPage'

const MOCK_DATA: CreatorInsights = {
  period: 'month',
  is_creator: true,
  overview: {
    published_jokes: 7,
    reach: 412,
    views: 1830,
    payoff_rate: 0.61,
    reactions: 240,
    favorites: 88,
    saves: 53,
    shares: 31,
    peak_read_hour: 21,
    daily_reach_28d: Array(28).fill(0).map((_, i) => i * 2),
    followers: 42,
    follower_growth_28d: Array(28).fill(0).map((_, i) => i * 2),
    avg_read_seconds: 14,
    read_rate: 0.58,
    completion_rate: 0.41,
  },
  reactions_breakdown: [{ reaction: 'lol', count: 120 }, { reaction: 'crying', count: 80 }],
  shares_breakdown: [{ platform: 'whatsapp', count: 14 }],
  source_mix: [{ source: 'daily', count: 700 }],
  top_jokes: [
    { id: 42, text: 'Why did the chicken cross the road?', views: 540, reactions: 80, saves: 22, shares: 9, payoff_rate: 0.7, avg_read_seconds: 18, read_rate: 0.64 },
    { id: 43, text: 'I told my wife she should embrace her mistakes.', views: 320, reactions: 60, saves: 15, shares: 5, payoff_rate: 0.55, avg_read_seconds: 22, read_rate: 0.6 },
  ],
  audience: {
    top_themes: [{ label: 'Work', count: 210 }],
    top_categories: [{ label: 'Dark', count: 180 }],
    top_formats: [{ label: 'One-liner', count: 300 }],
  },
  suggestions: [
    { kind: 'peak_hour', title: 'Post at 9 PM', detail: 'Your audience is most active at 9 PM.', data: { hour: 21 } },
    { kind: 'what_resonates', title: 'Dark humor lands', detail: 'Dark tone gets 0.35 reactions per view.', data: { top_tone: 'dark', reactions_per_view: 0.35 } },
    { kind: 'consistency', title: 'Time to post again', detail: "You haven't posted in 12 days.", data: { days_since: 12 } },
  ],
}

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{children}</MemoryRouter>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  Object.assign(breakpoint, { isMobile: false, isTablet: false, isDesktop: true, width: 1440 })
  mockUseCreatorInsights.mockReturnValue({
    data: MOCK_DATA,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  })
})

describe('CreatorInsightsPage', () => {
  it('renders inside Creator Studio with the "Insights" heading and tab marked current', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByRole('heading', { level: 1, name: 'Insights' })).toBeDefined()
    expect(screen.getByText('Creator Studio')).toBeDefined()
    expect(screen.getByTestId('studio-tab-insights').getAttribute('aria-current')).toBe('page')
  })

  it('renders KPI values: reach, views, payoff rate', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('412')).toBeDefined()
    expect(screen.getByText('1,830')).toBeDefined()
    expect(screen.getByText(/61%/)).toBeDefined()
  })

  it('renders top jokes with their text', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText(/why did the chicken/i)).toBeDefined()
    expect(screen.getByText(/embrace her mistakes/i)).toBeDefined()
  })

  it('renders suggestion card titles', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    // The peak-hour card is re-titled in local time from its data.hour (COPY-017).
    expect(screen.getByText(/most recorded views were near .* \(your time\)/i)).toBeDefined()
    expect(screen.getByText(/dark humor lands/i)).toBeDefined()
    expect(screen.getByText(/time to post again/i)).toBeDefined()
  })

  it('renders period selector buttons', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByRole('button', { name: /month/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /week/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /all time/i })).toBeDefined()
  })

  it('shows loading skeletons when isLoading', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    const skeletons = document.querySelectorAll('[data-slot="skeleton"]')
    expect(skeletons.length).toBeGreaterThanOrEqual(1)
  })

  it('shows not-creator empty state on 403 error', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: { response: { status: 403 } },
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getAllByText(/publish a joke/i).length).toBeGreaterThanOrEqual(1)
    // Basic insights are free: the 403 means "not a creator yet", never a paywall.
    expect(screen.getByRole('heading', { level: 1, name: 'Insights' })).toBeDefined()
    expect(screen.queryByTestId('creator-pro-gate')).toBeNull()
  })

  it('renders audience taste labels', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Work')).toBeDefined()
    expect(screen.getByText('Dark')).toBeDefined()
    expect(screen.getByText('One-liner')).toBeDefined()
  })

  it('zero-state shows only "No data" message and NOT the KPI row when published_jokes === 0', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        overview: { ...MOCK_DATA.overview, published_jokes: 0 },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    // Zero-state message should appear
    expect(screen.getByText(/no data yet for this period/i)).toBeDefined()
    // KPI values (reach/views) should NOT appear
    expect(screen.queryByText('412')).toBeNull()
    expect(screen.queryByText('1,830')).toBeNull()
  })

  it('clicking "Week" pill calls useCreatorInsights with "week"', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    const weekButton = screen.getByRole('button', { name: /week/i })
    fireEvent.click(weekButton)
    // The hook should have been called with 'week' after the click
    const calls = mockUseCreatorInsights.mock.calls
    const calledWithWeek = calls.some((args) => args[0] === 'week')
    expect(calledWithWeek).toBe(true)
  })

  it('renders followers KPI', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('42')).toBeDefined()
    // Verify the "Followers" label is also present
    expect(screen.getByText('Followers')).toBeDefined()
  })

  it('renders the reactions & shares breakdown section with friendly labels', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText(/reactions & shares/i)).toBeDefined()
    // COPY-011: one name for the concept, matching the per-joke '1 share' rows.
    expect(screen.queryByText(/share initiations/i)).toBeNull()
    // 'lol' -> '😂 LOL', 'whatsapp' -> 'WhatsApp'
    expect(screen.getByText(/LOL/)).toBeDefined()
    expect(screen.getByText('WhatsApp')).toBeDefined()
  })

  it('hides the audience taste section when all taste lists are empty', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        audience: { top_themes: [], top_categories: [], top_formats: [] },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.queryByText(/audience taste/i)).toBeNull()
  })

  it('renders the Attention read-time metrics (avg read time, read-through, completion)', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Attention')).toBeDefined()
    expect(screen.getAllByText('Avg reading time').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Reading time recorded').length).toBeGreaterThan(0)
    expect(screen.getByText(/completion \(story\)/i)).toBeDefined()
    // avg_read_seconds: 14 → "14s"; read_rate 0.58 → "58%"; completion 0.41 → "41%"
    expect(screen.getByText('14s')).toBeDefined()
    expect(screen.getByText('58%')).toBeDefined()
    expect(screen.getByText('41%')).toBeDefined()
  })

  it('formats avg read time over a minute as "Nm Ns"', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        overview: { ...MOCK_DATA.overview, avg_read_seconds: 95 },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('1m 35s')).toBeDefined()
  })

  it('degrades the Attention metrics to "—" when read-time fields are null', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        overview: {
          ...MOCK_DATA.overview,
          avg_read_seconds: null,
          read_rate: null,
          completion_rate: null,
        },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    // The Attention section still renders, with em-dashes for the null stats.
    expect(screen.getAllByText('Avg reading time').length).toBeGreaterThan(0)
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3)
  })

  it('per-joke counts are sentence case and agree with the number: "1 save", not "1 Saves" (VIS-017)', () => {
    withData({ top_jokes: [{ ...MOCK_DATA.top_jokes[0], views: 84, reactions: 6, saves: 1, shares: 1 }] })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    const row = screen.getByText('84').parentElement!.parentElement!
    expect(row).toHaveTextContent('84 views')
    expect(row).toHaveTextContent('6 reactions')
    expect(row).toHaveTextContent('1 save')
    expect(row).not.toHaveTextContent('1 saves')
    expect(row).toHaveTextContent('1 share')
    expect(row.textContent).not.toMatch(/dwell|sample/i)
  })

  it('renders per-joke avg read + read rate in the top-jokes rows', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    // First top joke: avg_read_seconds 18 → "18s", read_rate 0.64 → "64%"
    expect(screen.getByText('18s')).toBeDefined()
    expect(screen.getByText('64%')).toBeDefined()
    expect(screen.getAllByText('Avg reading time').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Reading time recorded').length).toBeGreaterThanOrEqual(1)
  })

  it('renders an em-dash for a null payoff_rate instead of crashing', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        overview: { ...MOCK_DATA.overview, payoff_rate: null },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getAllByText('Open rate').length).toBeGreaterThan(0)
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(1)
  })

  it('renders watch-time chips on a top joke when the API returns them', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        top_jokes: [
          {
            ...MOCK_DATA.top_jokes[0],
            avg_watch_seconds: 12,
            watch_completion_rate: 0.74,
          },
          MOCK_DATA.top_jokes[1],
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    // avg_watch_seconds 12 -> "0:12"; watch_completion_rate 0.74 -> "74%"
    expect(screen.getByText('0:12')).toBeDefined()
    expect(screen.getByText('74%')).toBeDefined()
    expect(screen.getByText('Avg playback sample')).toBeDefined()
    expect(screen.getByText('measured completion')).toBeDefined()
  })

  it('formats avg watch seconds over a minute as "m:ss"', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        top_jokes: [
          { ...MOCK_DATA.top_jokes[0], avg_watch_seconds: 72, watch_completion_rate: 0.5 },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('1:12')).toBeDefined()
  })

  it('omits both watch-time chips on a top joke when the fields are entirely absent', () => {
    // MOCK_DATA.top_jokes entries carry no avg_watch_seconds/watch_completion_rate
    // keys at all — mirrors current prod's absent-key contract.
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.queryByText('Avg playback sample')).toBeNull()
    expect(screen.queryByText('measured completion')).toBeNull()
  })

  it('omits both watch-time chips on a top joke when the fields are explicitly null', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        top_jokes: [
          {
            ...MOCK_DATA.top_jokes[0],
            avg_watch_seconds: null,
            watch_completion_rate: null,
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.queryByText('Avg playback sample')).toBeNull()
    expect(screen.queryByText('measured completion')).toBeNull()
  })

  it('renders one watch chip independently when only one of the two fields is present', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: {
        ...MOCK_DATA,
        top_jokes: [
          {
            ...MOCK_DATA.top_jokes[0],
            avg_watch_seconds: 5,
            watch_completion_rate: null,
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Avg playback sample')).toBeDefined()
    expect(screen.getByText('0:05')).toBeDefined()
    expect(screen.queryByText('measured completion')).toBeNull()
  })
})

describe('Creator insight measurement definitions', () => {
  it('shows server measurement notes, sample coverage and privacy suppression', () => {
    mockUseCreatorInsights.mockReturnValue({
      data: { ...MOCK_DATA,
        sample_coverage: { eligible_viewers: 8, impression_viewers: 5, dwell_samples: 9, audience_minimum: 20 },
        measurement_notes: { population: 'Signed-in consenting adults, excluding the creator.', attention: 'Time averages describe samples and segments.' },
        audience: { top_themes: [], top_categories: [], top_formats: [], sample_size: 8, minimum_sample_size: 20, suppressed: true },
      }, isLoading: false, isError: false, error: null, refetch: vi.fn(),
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Signed-in consenting adults, excluding the creator.')).toBeInTheDocument()
    expect(screen.getByText('Time averages describe samples and segments.')).toBeInTheDocument()
    expect(screen.getByText(/Audience groups need at least 20 eligible readers/)).toBeInTheDocument()
    expect(screen.getByTestId('studio-tab-content')).toHaveAttribute('href', '/create/content')
  })
})

it('withholds unavailable content text without presenting a purchase gate', () => {
  mockUseCreatorInsights.mockReturnValue({
    data: { ...MOCK_DATA, top_jokes: [{ ...MOCK_DATA.top_jokes[0], text: 'Withheld private content', content_available: false }] },
    isLoading: false, isError: false, error: null, refetch: vi.fn(),
  })
  render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
  expect(screen.queryByText('Withheld private content')).not.toBeInTheDocument()
  expect(screen.getByText('Content unavailable with current safety settings.')).toBeInTheDocument()
  expect(screen.queryByText(/subscribe to unlock/i)).not.toBeInTheDocument()
})

/** The value rendered in the KPI tile with this exact label (the KPI grid precedes the per-joke chips). */
function kpiValue(label: string): string | null | undefined {
  const [labelEl] = screen.getAllByText(label, { exact: true })
  return labelEl.nextElementSibling?.textContent
}

function withData(data: Partial<CreatorInsights>) {
  mockUseCreatorInsights.mockReturnValue({
    data: { ...MOCK_DATA, ...data }, isLoading: false, isError: false, error: null, refetch: vi.fn(),
  })
}

describe('Creator insight metric binding (UXC-007 / SWARM-010)', () => {
  it('binds "Open rate" to open_rate and shows payoff_rate as "Punchline reveal rate"', () => {
    withData({ overview: { ...MOCK_DATA.overview, open_rate: 0.513, payoff_rate: 0.249 } })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(kpiValue('Open rate')).toBe('51%')
    expect(kpiValue('Punchline reveal rate')).toBe('25%')
  })

  it('labels the per-joke payoff_rate chip "Punchline reveal rate", not "Open rate"', () => {
    withData({ overview: { ...MOCK_DATA.overview, open_rate: 0.513 } })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    // One KPI tile plus one chip per top joke (the chip is sentence case after its number).
    expect(screen.getAllByText(/^punchline reveal rate$/i)).toHaveLength(1 + MOCK_DATA.top_jokes.length)
    expect(screen.getAllByText('Open rate')).toHaveLength(1)
    expect(screen.getByText('70%')).toBeInTheDocument() // first joke payoff_rate 0.7
  })

  it('shows an em-dash for Open rate when open_rate is missing or null', () => {
    withData({ overview: { ...MOCK_DATA.overview, open_rate: null } })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(kpiValue('Open rate')).toBe('—')
  })
})

describe('Creator insight layout and notes (VIS-004 / SWARM-032 / UXC-014 / COPY-011)', () => {
  const notes = {
    population: 'Readers: signed-in adults who agreed to share analytics.',
    open_rate: 'Open rate: of the times your jokes appeared, the share opened the same day.',
  }

  it('keeps the measurement notes collapsed by default, as a bulleted list', () => {
    withData({ measurement_notes: notes })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    const details = screen.getByTestId('insights-measurement-notes')
    expect(details.tagName).toBe('DETAILS')
    expect(details).not.toHaveAttribute('open')
    const list = details.querySelector('ul')!
    expect(list.style.listStyleType).toBe('disc')
    expect(list.querySelectorAll('li')).toHaveLength(2)
  })

  it('puts the KPI grid before the notes on phones', () => {
    Object.assign(breakpoint, { isMobile: true, isTablet: false, isDesktop: false, width: 390 })
    withData({ measurement_notes: notes })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    const firstKpi = screen.getByText('Open rate')
    const notesEl = screen.getByTestId('insights-measurement-notes')
    expect(firstKpi.compareDocumentPosition(notesEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('describes sample coverage without engineering jargon', () => {
    withData({ sample_coverage: { eligible_viewers: 8, impression_viewers: 5, dwell_samples: 9, audience_minimum: 20 } })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText(/9 reading-time reports/)).toBeInTheDocument()
    expect(screen.queryByText(/dwell samples/)).not.toBeInTheDocument()
  })
})

describe('Creator insight peak hour (COPY-017)', () => {
  // vi.stubEnv writes process.env.TZ, which Node's Date honours immediately.
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('converts the UTC peak hour to the viewer\'s local time and says so', () => {
    vi.stubEnv('TZ', 'Asia/Yerevan') // UTC+4, no DST
    withData({ overview: { ...MOCK_DATA.overview, peak_read_hour: 20 } })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.queryByText('Peak Hour')).not.toBeInTheDocument()
    expect(kpiValue('Peak hour (your time)')).toMatch(/^00[:.]00$/)
  })

  it('words the peak-hour pattern in the same local time, never UTC', () => {
    vi.stubEnv('TZ', 'Asia/Yerevan')
    withData({
      overview: { ...MOCK_DATA.overview, peak_read_hour: 20 },
      suggestions: [{ kind: 'peak_hour', title: 'Most recorded views were near 20:00 UTC', detail: 'd', data: { hour: 20 } }],
    })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText(/^Most recorded views were near 00[:.]00 \(your time\)$/)).toBeInTheDocument()
    expect(screen.queryByText(/UTC/)).not.toBeInTheDocument()
  })

  it('keeps the minutes for half-hour time zones', () => {
    vi.stubEnv('TZ', 'Asia/Kolkata') // UTC+5:30
    withData({ overview: { ...MOCK_DATA.overview, peak_read_hour: 20 } })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(kpiValue('Peak hour (your time)')).toMatch(/^01[:.]30$/)
  })
})

describe('Creator insight contrast (A11Y-010)', () => {
  it('renders the active period pill as white text on the primary purple', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    const active = screen.getByRole('button', { name: 'Month' })
    expect(active).toHaveAttribute('aria-pressed', 'true')
    expect(active.style.background).toBe('var(--primary)')
    expect(active.style.color).toBe('var(--primary-foreground)')
  })

  it('uses the opaque secondary-text token for KPI labels, never the low-contrast greys', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Reach').style.color).toBe('var(--color-text-secondary)')
    expect(screen.getByText('Open rate').style.color).toBe('var(--primary-foreground)')
    const html = document.body.innerHTML.toLowerCase()
    expect(html).not.toContain('#a1a1aa')
    expect(html).not.toContain('rgb(161, 161, 170)')
    expect(html).not.toContain('rgba(255, 255, 255, 0.75)')
    // Top-joke rank numbers: light purple on white was 2.6:1; the primary purple passes.
    expect(screen.getByText('1').style.color).toBe('var(--primary)')
  })
})

describe('Creator insight sentence case (VIS-017)', () => {
  it('uses sentence case for the period pill and section titles', () => {
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(screen.getByRole('button', { name: 'All time' })).toBeInTheDocument()
    expect(screen.getByText('Top jokes')).toBeInTheDocument()
    expect(screen.getByText('Audience taste')).toBeInTheDocument()
    expect(screen.getByText('28-day reach')).toBeInTheDocument()
  })
})

describe('Creator insight terminology (COPY-006 / D-05)', () => {
  it('shows Saves but no Favorites tile while readers have one Save verb', () => {
    withData({ overview: { ...MOCK_DATA.overview, saves: 12, favorites: 3 } })
    render(<CreatorInsightsPage />, { wrapper: makeWrapper() })
    expect(kpiValue('Saves')).toBe('12')
    expect(screen.queryByText('Favorites', { exact: true })).not.toBeInTheDocument()
  })
})
