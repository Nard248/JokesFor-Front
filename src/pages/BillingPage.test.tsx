import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { BillingPlan, MySubscription, BillingEntitlements } from '@/features/billing'

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="shell">{children}</div>
  ),
}))

const mockUseBillingPlans = vi.fn()
const mockUseMySubscription = vi.fn()
const mockUseEntitlements = vi.fn()
const mockUseCreateCheckoutSession = vi.fn()
const mockUseCreatePortalSession = vi.fn()

vi.mock('@/features/billing', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/billing')>()
  return {
    ...original,
    useBillingPlans: () => mockUseBillingPlans(),
    useMySubscription: () => mockUseMySubscription(),
    useEntitlements: () => mockUseEntitlements(),
    useCreateCheckoutSession: () => mockUseCreateCheckoutSession(),
    useCreatePortalSession: () => mockUseCreatePortalSession(),
  }
})

// ── Fixtures ───────────────────────────────────────────────────────────────

const MOCK_PLANS: BillingPlan[] = [
  {
    slug: 'free',
    name: 'Free',
    description: 'The basics, forever free.',
    interval: null,
    amount_cents: 0,
    currency: 'usd',
    amount_display: 'Free',
    features: { creator_analytics: false, daily_joke_preview: false, mature_content_addon: false },
    limits: { free_joke_reads_per_day: null, mystery_box_rolls_per_day: 1, submissions_per_day: 2, daily_jokes_per_day: 3, daily_joke_history_days: 7 },
    sort_order: 0,
  },
  {
    slug: 'supporter',
    name: 'Supporter',
    description: 'More jokes, more laughs.',
    interval: 'month',
    amount_cents: 499,
    currency: 'usd',
    amount_display: '$4.99 / mo',
    features: { creator_analytics: false, daily_joke_preview: true, mature_content_addon: true },
    limits: { mystery_box_rolls_per_day: 5, submissions_per_day: 10, daily_jokes_per_day: 10, daily_joke_history_days: 30 },
    sort_order: 1,
  },
  {
    slug: 'creator_pro',
    purchase_available: true,
    name: 'Creator Pro',
    description: 'For comedians who mean business.',
    interval: 'month',
    amount_cents: 1299,
    currency: 'usd',
    amount_display: '$12.99 / mo',
    features: { creator_analytics: true, creator_content_explorer: true, creator_exports: true, daily_joke_preview: true, mature_content_addon: true },
    limits: { mystery_box_rolls_per_day: null, submissions_per_day: null, daily_jokes_per_day: null, daily_joke_history_days: null },
    sort_order: 2,
  },
]

const MOCK_SUBSCRIPTION_FREE: MySubscription = {
  plan_slug: 'free',
  plan_name: 'Free',
  status: 'free',
  current_period_end: null,
  cancel_at_period_end: false,
  stripe_customer_id: null,
}

const MOCK_SUBSCRIPTION_ACTIVE: MySubscription = {
  plan_slug: 'supporter',
  plan_name: 'Supporter',
  status: 'active',
  current_period_end: '2026-07-19T00:00:00Z',
  cancel_at_period_end: false,
  stripe_customer_id: 'cus_mock123',
}

const MOCK_ENTITLEMENTS: BillingEntitlements = {
  plan: 'free',
  features: {
    creator_analytics: false,
    daily_joke_preview: false,
    mature_content_addon: false,
  },
  limits: {
    mystery_box_rolls_per_day: 1,
    submissions_per_day: 2,
    daily_jokes_per_day: 3,
    daily_joke_history_days: 7,
  },
}

// ── Helpers ────────────────────────────────────────────────────────────────

function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: React.ReactNode }) => (
    <HelmetProvider>
      <QueryClientProvider client={qc}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>
  )
}

function setupDefaults() {
  mockUseBillingPlans.mockReturnValue({ data: MOCK_PLANS, isLoading: false, isError: false })
  mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_FREE, isLoading: false })
  mockUseEntitlements.mockReturnValue({ data: MOCK_ENTITLEMENTS, isLoading: false })
  mockUseCreateCheckoutSession.mockReturnValue({ mutate: vi.fn(), isPending: false, variables: undefined })
  mockUseCreatePortalSession.mockReturnValue({ mutate: vi.fn(), isPending: false })
}

// ── Import page AFTER mocks ────────────────────────────────────────────────
import { BillingPage } from './BillingPage'

// ── Tests ──────────────────────────────────────────────────────────────────

describe('BillingPage', () => {
  beforeEach(() => {
    setupDefaults()
  })


  it('does not sell Supporter or reader privileges from a stale catalog', () => {
    render(<BillingPage />, { wrapper: makeWrapper() })
    expect(screen.queryByTestId('plan-card-supporter')).toBeNull()
    expect(screen.queryByText('Mystery box rolls / day')).toBeNull()
    expect(screen.queryByText('Daily jokes / day')).toBeNull()
    expect(screen.queryByText('Mature content')).toBeNull()
    expect(screen.queryByText('Joke history (days)')).toBeNull()
  })

  describe('plans rendering', () => {
    it('renders free and creator plans while retiring reader plans', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      // "Free" appears in both plan name and price display; use getAllByText
      expect(screen.getAllByText('Free').length).toBeGreaterThanOrEqual(1)
      expect(screen.getByTestId('plan-card-free')).toBeDefined()
      expect(screen.queryByTestId('plan-card-supporter')).toBeNull()
      expect(screen.getByTestId('plan-card-creator_pro')).toBeDefined()
    })

    it('renders amount_display for each plan without hardcoding prices', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('plan-price-creator_pro').textContent).toBe('$12.99 / mo')
      // VIS-011: a price that only repeats the plan name ("Free" / "Free") is hidden.
      expect(screen.queryByTestId('plan-price-free')).toBeNull()
      expect(within(screen.getByTestId('plan-card-free')).getAllByText('Free')).toHaveLength(1)
    })

    it('still shows a free plan price when it says something the name does not', () => {
      mockUseBillingPlans.mockReturnValue({
        data: MOCK_PLANS.map((plan) => plan.slug === 'free' ? { ...plan, name: 'Starter', amount_display: 'Free' } : plan),
        isLoading: false, isError: false,
      })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('plan-price-free').textContent).toBe('Free')
    })

    it('shows "Current plan" badge on the active plan', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('current-badge-free')).toBeDefined()
      expect(screen.queryByTestId('current-badge-supporter')).toBeNull()
      expect(screen.queryByTestId('current-badge-creator_pro')).toBeNull()
    })

    it('identifies the existing Supporter subscription without selling it again', () => {
      mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_ACTIVE, isLoading: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByText('Supporter subscription')).toBeInTheDocument()
      expect(screen.queryByTestId('plan-card-supporter')).toBeNull()
      expect(screen.queryByTestId('current-badge-free')).toBeNull()
    })

    it('shows subscribe buttons on non-current plans', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.queryByTestId('subscribe-btn-supporter')).toBeNull()
      expect(screen.getByTestId('subscribe-btn-creator_pro')).toBeDefined()
      // Current plan shows "You're on this plan" text instead
      expect(screen.queryByTestId('subscribe-btn-free')).toBeNull()
    })

    it('shows "Manage subscription" (not Subscribe) on other plans when subscribed', () => {
      // supporter is the active/current plan; free + creator_pro are other paid/free plans
      mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_ACTIVE, isLoading: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('manage-plan-btn-creator_pro')).toBeDefined()
      expect(screen.getByTestId('manage-plan-btn-free')).toBeDefined()
      // No second-checkout Subscribe buttons while a live subscription exists.
      expect(screen.queryByTestId('subscribe-btn-creator_pro')).toBeNull()
      expect(screen.queryByTestId('subscribe-btn-free')).toBeNull()
    })

    it('routes a plan-card "Manage subscription" click to the portal', () => {
      const portalSpy = vi.fn()
      mockUseCreatePortalSession.mockReturnValue({ mutate: portalSpy, isPending: false })
      mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_ACTIVE, isLoading: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      fireEvent.click(screen.getByTestId('manage-plan-btn-creator_pro'))
      expect(portalSpy).toHaveBeenCalled()
    })

    it('renders plans grid', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('plans-grid')).toBeDefined()
    })
  })

  describe('loading state', () => {
    it('shows skeletons when loading', () => {
      mockUseBillingPlans.mockReturnValue({ data: undefined, isLoading: true, isError: false })
      mockUseMySubscription.mockReturnValue({ data: undefined, isLoading: true })
      mockUseEntitlements.mockReturnValue({ data: undefined, isLoading: true })
      render(<BillingPage />, { wrapper: makeWrapper() })
      const skeletons = document.querySelectorAll('[data-slot="skeleton"]')
      expect(skeletons.length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('subscribe flow', () => {
    it('calls checkout mutation when subscribe button is clicked', async () => {
      const mutateSpy = vi.fn()
      mockUseCreateCheckoutSession.mockReturnValue({ mutate: mutateSpy, isPending: false, variables: undefined })
      render(<BillingPage />, { wrapper: makeWrapper() })
      const btn = screen.getByTestId('subscribe-btn-creator_pro')
      fireEvent.click(btn)
      expect(mutateSpy).toHaveBeenCalledWith(
        'creator_pro',
        expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
      )
    })

    it('shows demo message on successful checkout in mock mode', async () => {
      const mutateSpy = vi.fn().mockImplementation((_slug, { onSuccess }) => {
        onSuccess({ url: 'https://checkout.stripe.com/demo?plan=creator_pro' })
      })
      mockUseCreateCheckoutSession.mockReturnValue({ mutate: mutateSpy, isPending: false, variables: undefined })
      render(<BillingPage />, { wrapper: makeWrapper() })
      fireEvent.click(screen.getByTestId('subscribe-btn-creator_pro'))
      await waitFor(() => {
        expect(screen.getByTestId('demo-message')).toBeDefined()
        expect(screen.getByTestId('demo-message').textContent).toContain('(demo)')
      })
    })
  })

  describe('active subscription conflict (409) on checkout', () => {
    it('redirects to the portal (demo) when the 409 returns a portal_url', async () => {
      const mutateSpy = vi.fn().mockImplementation((_slug, { onError }) => {
        onError({
          response: {
            status: 409,
            data: { code: 'active_subscription', portal_url: 'https://billing.stripe.com/p/guard' },
          },
        })
      })
      mockUseCreateCheckoutSession.mockReturnValue({ mutate: mutateSpy, isPending: false, variables: undefined })
      render(<BillingPage />, { wrapper: makeWrapper() })
      fireEvent.click(screen.getByTestId('subscribe-btn-creator_pro'))
      await waitFor(() => {
        expect(screen.getByTestId('demo-message').textContent).toContain('Portal')
        expect(screen.getByTestId('demo-message').textContent).toContain('billing.stripe.com')
      })
    })

    it('shows a Manage notice when the 409 has no portal_url', async () => {
      const mutateSpy = vi.fn().mockImplementation((_slug, { onError }) => {
        onError({ response: { status: 409, data: { code: 'active_subscription' } } })
      })
      mockUseCreateCheckoutSession.mockReturnValue({ mutate: mutateSpy, isPending: false, variables: undefined })
      render(<BillingPage />, { wrapper: makeWrapper() })
      fireEvent.click(screen.getByTestId('subscribe-btn-creator_pro'))
      await waitFor(() => {
        expect(screen.getByTestId('active-sub-notice')).toBeDefined()
      })
    })

    it('the 409 notice Manage button opens the portal', async () => {
      const portalSpy = vi.fn()
      mockUseCreatePortalSession.mockReturnValue({ mutate: portalSpy, isPending: false })
      const mutateSpy = vi.fn().mockImplementation((_slug, { onError }) => {
        onError({ response: { status: 409, data: { code: 'active_subscription' } } })
      })
      mockUseCreateCheckoutSession.mockReturnValue({ mutate: mutateSpy, isPending: false, variables: undefined })
      render(<BillingPage />, { wrapper: makeWrapper() })
      fireEvent.click(screen.getByTestId('subscribe-btn-creator_pro'))
      await waitFor(() => screen.getByTestId('active-sub-notice'))
      fireEvent.click(screen.getByTestId('active-sub-manage-btn'))
      expect(portalSpy).toHaveBeenCalled()
    })
  })

  describe('dormant / billing unavailable state', () => {
    it('shows billing unavailable banner on 503 checkout error', async () => {
      const mutateSpy = vi.fn().mockImplementation((_slug, { onError }) => {
        onError({ response: { status: 503 } })
      })
      mockUseCreateCheckoutSession.mockReturnValue({ mutate: mutateSpy, isPending: false, variables: undefined })
      render(<BillingPage />, { wrapper: makeWrapper() })
      fireEvent.click(screen.getByTestId('subscribe-btn-creator_pro'))
      await waitFor(() => {
        expect(screen.getByTestId('billing-unavailable')).toBeDefined()
        expect(screen.getByTestId('billing-unavailable').textContent).toContain("Billing isn't enabled yet")
      })
    })

    it('shows billing unavailable banner on 503 portal error', async () => {
      mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_ACTIVE, isLoading: false })
      const portalSpy = vi.fn().mockImplementation((_void, { onError }) => {
        onError({ response: { status: 503 } })
      })
      mockUseCreatePortalSession.mockReturnValue({ mutate: portalSpy, isPending: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      fireEvent.click(screen.getByTestId('manage-billing-btn'))
      await waitFor(() => {
        expect(screen.getByTestId('billing-unavailable')).toBeDefined()
      })
    })
  })

  describe('entitlements panel', () => {
    it('renders entitlements panel', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('entitlements-panel')).toBeDefined()
    })

    it('includes basic insights despite stale plan feature flags', () => {
      // The current plan (Supporter) has no card, so the panel lists the features.
      mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_ACTIVE, isLoading: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('entitlement-feature-creator_analytics')).toHaveTextContent('Included')
      expect(screen.queryByTestId('entitlement-feature-daily_joke_preview')).toBeNull()
      expect(screen.queryByTestId('entitlement-feature-mature_content_addon')).toBeNull()
    })

    it('does not repeat the feature list when the current plan card already shows it (VIS-011)', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('entitlements-panel')).toBeInTheDocument()
      expect(screen.queryByTestId('entitlement-feature-creator_analytics')).toBeNull()
      // "Basic creator insights · Included" appears once per plan card, never a third time.
      expect(screen.getAllByText('Basic creator insights · Included')).toHaveLength(2)
    })

    it('does not present service quotas as subscription benefits', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      for (const key of ['mystery_box_rolls_per_day', 'submissions_per_day', 'daily_jokes_per_day', 'daily_joke_history_days']) {
        expect(screen.queryByTestId(`entitlement-limit-${key}`)).toBeNull()
      }
    })
  })

  describe('manage billing button', () => {
    it('does NOT show manage billing button for free plan', () => {
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.queryByTestId('manage-billing-btn')).toBeNull()
    })

    it('shows manage billing button when subscription is active', () => {
      mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_ACTIVE, isLoading: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('manage-billing-btn')).toBeDefined()
    })

    it('keeps billing history accessible after an existing subscription is canceled', () => {
      mockUseMySubscription.mockReturnValue({ data: { ...MOCK_SUBSCRIPTION_ACTIVE, status: 'canceled' }, isLoading: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('manage-billing-btn')).toBeInTheDocument()
    })

    it('shows demo message on successful portal session in mock mode', async () => {
      mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_ACTIVE, isLoading: false })
      const portalSpy = vi.fn().mockImplementation((_void, { onSuccess }) => {
        onSuccess({ url: 'https://billing.stripe.com/demo/portal' })
      })
      mockUseCreatePortalSession.mockReturnValue({ mutate: portalSpy, isPending: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      fireEvent.click(screen.getByTestId('manage-billing-btn'))
      await waitFor(() => {
        expect(screen.getByTestId('demo-message').textContent).toContain('(demo)')
        expect(screen.getByTestId('demo-message').textContent).toContain('Portal')
      })
    })

    it('surfaces a renewal date in the manage card for an active subscription', () => {
      mockUseMySubscription.mockReturnValue({ data: MOCK_SUBSCRIPTION_ACTIVE, isLoading: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByText(/renews/i)).toBeDefined()
    })

    it('surfaces a cancellation notice when cancel_at_period_end is set', () => {
      mockUseMySubscription.mockReturnValue({
        data: { ...MOCK_SUBSCRIPTION_ACTIVE, cancel_at_period_end: true },
        isLoading: false,
      })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByText(/cancels on/i)).toBeDefined()
    })
  })

  describe('empty / no plans state', () => {
    it('shows an intentional "coming soon" card when the backend returns zero plans', () => {
      mockUseBillingPlans.mockReturnValue({ data: [], isLoading: false, isError: false })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('no-plans')).toBeDefined()
      expect(screen.queryByTestId('plans-grid')).toBeNull()
    })
  })

  describe('placeholder plan resilience', () => {
    it('renders a fallback price for a plan with a blank amount_display', () => {
      mockUseBillingPlans.mockReturnValue({
        data: [{ ...MOCK_PLANS[2], amount_display: '' }],
        isLoading: false,
        isError: false,
      })
      render(<BillingPage />, { wrapper: makeWrapper() })
      expect(screen.getByTestId('plan-price-creator_pro').textContent).toBe('—')
    })
  })
})

describe('creator tooling benefit labels', () => {
  beforeEach(setupDefaults)
  it('does not offer paid checkout until the API confirms purchase availability', () => {
    mockUseBillingPlans.mockReturnValue({ data: MOCK_PLANS.map((plan) => ({ ...plan, purchase_available: false })), isLoading: false, isError: false })
    render(<BillingPage />, { wrapper: makeWrapper() })
    expect(screen.getByRole('button', { name: 'Purchases unavailable' })).toBeDisabled()
    expect(screen.queryByTestId('subscribe-btn-creator_pro')).not.toBeInTheDocument()
  })
  it('uses friendly labels and never markets the compatibility reading allowance', () => {
    render(<BillingPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Content workbench')).toBeInTheDocument()
    expect(screen.getByText('Content CSV exports')).toBeInTheDocument()
    expect(screen.queryByText(/free_joke_reads_per_day/)).not.toBeInTheDocument()
  })
  it('labels the community audience feature and never shows its raw key', () => {
    mockUseBillingPlans.mockReturnValue({
      data: MOCK_PLANS.map((plan) => plan.slug === 'creator_pro' ? { ...plan, features: { ...plan.features, creator_community_insights: true } } : plan),
      isLoading: false, isError: false,
    })
    render(<BillingPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Community audience insights')).toBeInTheDocument()
    expect(screen.queryByText('creator_community_insights')).not.toBeInTheDocument()
  })
  it('presents the creator_pro plan as "Creator Pro" even when the API name is decorated', () => {
    mockUseBillingPlans.mockReturnValue({
      data: MOCK_PLANS.map((plan) => plan.slug === 'creator_pro' ? { ...plan, name: 'Creator Pro (Monthly)' } : plan),
      isLoading: false, isError: false,
    })
    render(<BillingPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Creator Pro')).toBeInTheDocument()
    expect(screen.queryByText('Creator Pro (Monthly)')).not.toBeInTheDocument()
  })
})

describe('billing button hierarchy (VIS-011, SWARM-035)', () => {
  beforeEach(setupDefaults)

  const PRO_SUBSCRIPTION: MySubscription = {
    plan_slug: 'creator_pro',
    plan_name: 'Creator Pro',
    status: 'active',
    current_period_end: '2026-12-20T00:00:00Z',
    cancel_at_period_end: false,
    stripe_customer_id: 'cus_pro',
  }

  it('a Creator Pro subscriber sees exactly one primary button: Manage billing', () => {
    mockUseMySubscription.mockReturnValue({ data: PRO_SUBSCRIPTION, isLoading: false })
    const { container } = render(<BillingPage />, { wrapper: makeWrapper() })
    const primaries = container.querySelectorAll('.btn-flow-primary')
    expect(primaries).toHaveLength(1)
    expect(primaries[0]).toHaveTextContent('Manage billing')
  })

  it("the Free card's portal action is secondary and says where it goes", () => {
    mockUseMySubscription.mockReturnValue({ data: PRO_SUBSCRIPTION, isLoading: false })
    render(<BillingPage />, { wrapper: makeWrapper() })
    const freeAction = screen.getByTestId('manage-plan-btn-free')
    expect(freeAction).toHaveClass('btn-flow-ghost')
    expect(freeAction).not.toHaveClass('btn-flow-primary')
    expect(freeAction).toHaveTextContent('Downgrade in billing portal')
  })

  it('a free reader sees at most one primary button', () => {
    const { container } = render(<BillingPage />, { wrapper: makeWrapper() })
    expect(container.querySelectorAll('.btn-flow-primary').length).toBeLessThanOrEqual(1)
  })
})

describe('billing copy (VIS-017)', () => {
  beforeEach(setupDefaults)
  it('uses sentence case for the page eyebrow', () => {
    render(<BillingPage />, { wrapper: makeWrapper() })
    expect(screen.getByText('Billing & plans')).toBeInTheDocument()
    expect(screen.queryByText('Billing & Plans')).toBeNull()
  })
})

describe('billing headings and title (A11Y-014)', () => {
  beforeEach(setupDefaults)
  it('has exactly one h1 and a specific tab title', async () => {
    render(<BillingPage />, { wrapper: makeWrapper() })
    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0]).toHaveTextContent('Pick your plan.')
    expect(screen.getByRole('heading', { level: 2, name: 'Your creator tools' })).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('Billing & plans · JokesFor'))
  })
})
