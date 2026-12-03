import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

vi.mock('@/components/FlowAppShell', () => ({
  FlowAppShell: ({ children }: { children: React.ReactNode }) => <div data-testid="shell">{children}</div>,
}))

vi.mock('@/features/auth', () => ({
  useAuth: () => ({ user: { username: 'daisy', first_name: 'Daisy' } }),
}))

// Mutable fixtures so each test can control what the profile hooks return.
let profileData: unknown = undefined
let activityData: unknown[] = []
let achievementsData: unknown[] = []

vi.mock('@/features/profile', () => ({
  useProfile: () => ({ data: profileData }),
  useActivity: () => ({ data: activityData }),
  useAchievements: () => ({ data: achievementsData }),
}))

// Reader collections flag (D-05). The pre-D-05 tests below run with it on,
// which is the UI the flag restores; the D-05 block switches it off.
const features = vi.hoisted(() => ({ readerCollections: true }))
vi.mock('@/lib/features', () => ({ FEATURES: features }))

import { ProfilePage } from './ProfilePage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <ProfilePage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  profileData = undefined
  activityData = []
  achievementsData = []
  features.readerCollections = true
})

describe('ProfilePage — Edit profile navigation', () => {
  it('renders "Edit profile" as a link to the Settings editor (not a dead button)', () => {
    renderPage()
    const editProfile = screen.getByText('Edit profile').closest('a')
    expect(editProfile).not.toBeNull()
    expect(editProfile?.getAttribute('href')).toBe('/settings')
  })

  it('keeps the Settings link working too', () => {
    renderPage()
    const settings = screen.getByText('Settings').closest('a')
    expect(settings?.getAttribute('href')).toBe('/settings')
  })
})

describe('ProfilePage — no fabricated stats', () => {
  it('shows honest placeholders (not the old invented 42 / 5 / 14) when profile has not loaded', () => {
    profileData = undefined
    renderPage()
    // The previously-hardcoded fabricated counts must never render.
    expect(screen.queryByText('42')).toBeNull()
    expect(screen.queryByText('5')).toBeNull()
    expect(screen.queryByText('14')).toBeNull()
    // Each stat renders an honest em-dash instead.
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3)
  })
})

describe('ProfilePage — renders real profile data', () => {
  it('renders the real display name, handle, bio, member-since and real stat counts', () => {
    profileData = {
      name: 'Pun Queen',
      username: '@punqueen',
      email: 'pq@example.com',
      bio: 'Certified groan-maker.',
      memberSince: '2026-01-15',
      isPremium: true,
      stats: { jokesSaved: 9, jokesShared: 4, collections: 2, daysActive: 30 },
      humorDNA: [],
      avatarUrl: null,
    }
    renderPage()
    expect(screen.getByText('Pun Queen')).toBeTruthy()
    expect(screen.getByText('@punqueen')).toBeTruthy()
    expect(screen.getByText('Certified groan-maker.')).toBeTruthy()
    // Real counts render; the mock "Laugh Master" fixture never leaks through.
    expect(screen.getByText('9')).toBeTruthy()
    expect(screen.getByText('2')).toBeTruthy()
    expect(screen.getByText('30')).toBeTruthy()
    expect(screen.queryByText('Laugh Master')).toBeNull()
  })
})

describe('ProfilePage — achievements render icons, not slug text (A11Y-006 / MOB-002 / COPY-001)', () => {
  const slugs = ['star', 'pen-tool', 'megaphone', 'heart', 'thumbs-up', 'not-a-known-slug']

  it('never prints the API icon slug as visible text and renders a hidden svg per tile', () => {
    achievementsData = slugs.map((icon, i) => ({
      id: `a${i}`,
      title: `Title ${i}`,
      description: `Description ${i}`,
      icon,
      unlocked: i % 2 === 0,
    }))
    renderPage()
    for (const slug of slugs) {
      expect(screen.queryByText(slug)).toBeNull()
    }
    const tiles = screen.getAllByTestId('achievement-tile')
    expect(tiles).toHaveLength(slugs.length)
    for (const tile of tiles) {
      const svg = tile.querySelector('svg')
      expect(svg).not.toBeNull()
      expect(svg?.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('renders activity rows with an icon instead of the raw type or emoji text', () => {
    activityData = [
      { id: 1, type: 'save', description: 'Saved a joke', timeAgo: '2 hours ago', icon: '🔖' },
      { id: 2, type: 'mystery', description: 'Did a thing', timeAgo: '1 day ago', icon: '•' },
    ]
    renderPage()
    expect(screen.queryByText('🔖')).toBeNull()
    expect(screen.queryByText('•')).toBeNull()
    // text div -> text column -> row
    const row = screen.getByText('Saved a joke').parentElement?.parentElement
    expect(row?.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
  })

  it('labels locked tiles "Locked" in text, without opacity, and leaves unlocked tiles unlabelled', () => {
    achievementsData = [
      { id: 'u', title: 'Unlocked one', description: 'Done', icon: 'star', unlocked: true },
      { id: 'l', title: 'Locked one', description: 'Not yet', icon: 'gavel', unlocked: false },
    ]
    renderPage()
    const [unlocked, locked] = screen.getAllByTestId('achievement-tile')
    expect(locked.textContent).toContain('Locked')
    expect(unlocked.textContent).not.toContain('Locked')
    expect(locked.style.opacity).toBe('')
    // Long words wrap inside the tile instead of overflowing the grid.
    expect(locked.style.minWidth).toBe('0')
    expect(locked.style.overflowWrap).toBe('anywhere')
  })
})

describe('ProfilePage — no dead bio prompt (SWARM-029)', () => {
  const base = {
    name: 'Pun Queen',
    username: '@punqueen',
    email: 'pq@example.com',
    memberSince: '2026-01-15',
    isPremium: false,
    stats: { jokesSaved: 0, jokesShared: 0, collections: 0, daysActive: 1 },
    humorDNA: [],
    avatarUrl: null,
  }

  it.each([
    ['null', null],
    ['empty', ''],
    ['whitespace-only', '   '],
  ])('renders no bio paragraph and no "No bio yet" prompt when the bio is %s', (_label, bio) => {
    profileData = { ...base, bio }
    const { container } = renderPage()
    expect(screen.queryByText(/No bio yet/i)).toBeNull()
    expect(container.querySelector('article p')).toBeNull()
  })

  it('renders no prompt before the profile has loaded', () => {
    profileData = undefined
    renderPage()
    expect(screen.queryByText(/No bio yet/i)).toBeNull()
  })
})

describe('ProfilePage — reader collections off (D-05: one Saved destination)', () => {
  const stats = { jokesSaved: 3, jokesShared: 0, collections: 1, daysActive: 7 }

  it('hides the Collections stat a reader can no longer open', () => {
    features.readerCollections = false
    profileData = { name: 'New Reader', username: '@new', stats, humorDNA: [] }
    renderPage()
    expect(screen.queryByText('Collections')).toBeNull()
    expect(screen.getByText('Saved jokes')).toBeTruthy()
    expect(screen.getByText('3')).toBeTruthy()
  })

  it('hides the favorite badge that cannot be earned without Favorites', () => {
    features.readerCollections = false
    achievementsData = [
      { id: 'first_save', title: 'First Save', description: 'Saved your first joke', icon: 'bookmark', unlocked: true },
      { id: 'first_favorite', title: 'First Favorite', description: 'Favorited your first joke', icon: 'heart', unlocked: false },
    ]
    renderPage()
    expect(screen.queryByText('First Favorite')).toBeNull()
    expect(screen.getByText('First Save')).toBeTruthy()
  })

  it('shows both again when the flag is turned back on', () => {
    profileData = { name: 'New Reader', username: '@new', stats, humorDNA: [] }
    achievementsData = [
      { id: 'first_favorite', title: 'First Favorite', description: 'Favorited your first joke', icon: 'heart', unlocked: false },
    ]
    renderPage()
    expect(screen.getByText('Collections')).toBeTruthy()
    expect(screen.getByText('First Favorite')).toBeTruthy()
  })
})

describe('ProfilePage — page title (A11Y-014)', () => {
  it('names the page in the document title', async () => {
    renderPage()
    await waitFor(() => expect(document.title).toBe('Your profile · JokesFor'))
  })
})
