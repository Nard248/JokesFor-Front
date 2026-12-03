import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { NotificationDTO } from '@/lib/api'

const mockMark = vi.fn()
let notifications: NotificationDTO[]

vi.mock('@/features/notifications', () => ({
  useNotifications: () => ({ data: notifications }),
  useMarkAllRead: () => ({ mutate: mockMark, isPending: false }),
}))

// AppealButton itself is covered by its own test suite (modal/mutation
// behavior); here it's stubbed to a simple marker so these tests only assert
// NotificationsPanel's own mapping/CTA-gating logic.
vi.mock('@/components/AppealButton', () => ({
  AppealButton: ({ jokeId, submissionId, label }: { jokeId?: number; submissionId?: number; label?: string }) => (
    <button data-testid="appeal-cta" data-joke-id={jokeId} data-submission-id={submissionId}>
      {label}
    </button>
  ),
}))

import { NotificationsPanel } from './NotificationsPanel'

function renderPanel() {
  return render(
    <MemoryRouter>
      <NotificationsPanel onClose={() => {}} />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  notifications = [
    { id: 1, verb: 'followed_you', read: false, created_at: 'x', actor: { id: 7, name: 'Pun Queen', username: '@pq' }, joke: null },
    { id: 2, verb: 'joke_published', read: false, created_at: 'x', actor: null, joke: { id: 42, preview: 'Why did the...' } },
  ]
})

describe('NotificationsPanel', () => {
  it('renders mapped notifications', () => {
    renderPanel()
    expect(screen.getByText('Pun Queen followed you')).toBeTruthy()
    expect(screen.getByText('Your joke was published')).toBeTruthy()
  })

  it('mark all read fires the mutation', () => {
    renderPanel()
    fireEvent.click(screen.getByTestId('mark-all-read'))
    expect(mockMark).toHaveBeenCalledTimes(1)
  })

  it('shows the empty state when there are no notifications', () => {
    notifications = []
    renderPanel()
    expect(screen.getByText(/caught up/)).toBeTruthy()
  })

  describe('joke_removed', () => {
    it('shows the reason + appeal deadline and an Appeal CTA wired to the joke id', () => {
      notifications = [
        {
          id: 3, verb: 'joke_removed', read: false, created_at: 'x', actor: null,
          joke: { id: 99, preview: 'A removed joke' },
          data: { reason: 'harassment', appeal_deadline: '2026-08-20T00:00:00Z' },
        },
      ]
      renderPanel()
      expect(screen.getByText(/Reason: Harassment/)).toBeTruthy()
      expect(screen.getByText(/Appeal by August 20, 2026/)).toBeTruthy()
      const cta = screen.getByTestId('appeal-cta')
      expect(cta.getAttribute('data-joke-id')).toBe('99')
      expect(cta.textContent).toBe('Appeal')
    })

    // UXC-011: name the removed joke so the author knows which one it was.
    it('quotes the removed joke next to the reason', () => {
      notifications = [
        {
          id: 15, verb: 'joke_removed', read: false, created_at: 'x', actor: null,
          joke: { id: 99, preview: 'Why did the scarecrow win an award?' },
          data: { reason: 'spam' },
        },
      ]
      renderPanel()
      const quote = screen.getByTestId('notification-quote')
      expect(quote.textContent).toContain('Why did the scarecrow win an award?')
      // Truncated visually, full value on hover.
      expect(quote.getAttribute('title')).toBe('Why did the scarecrow win an award?')
      expect(screen.getByText(/Reason: Spam/)).toBeTruthy()
    })

    it('falls back to the original copy when data is absent (older notifications, no crash)', () => {
      notifications = [
        { id: 4, verb: 'joke_removed', read: false, created_at: 'x', actor: null, joke: { id: 5, preview: 'An old joke' } },
      ]
      renderPanel()
      expect(screen.getByText('A joke was removed')).toBeTruthy()
      expect(screen.getByText('An old joke')).toBeTruthy()
      // Still gets a CTA — the joke id is known even without `data`.
      expect(screen.getByTestId('appeal-cta').getAttribute('data-joke-id')).toBe('5')
    })
  })

  describe('joke_rejected', () => {
    it('with submission_id: shows the rejection reason and an inline Appeal CTA wired to the submission id (not the /create link)', () => {
      notifications = [
        {
          id: 6, verb: 'joke_rejected', read: false, created_at: 'x', actor: null, joke: null,
          data: { submission_id: 501, rejection_reason: 'Too similar to an existing joke.' },
        },
      ]
      renderPanel()
      expect(screen.getByText('Your submission was rejected')).toBeTruthy()
      expect(screen.getByText('Too similar to an existing joke.')).toBeTruthy()
      const cta = screen.getByTestId('appeal-cta')
      expect(cta.getAttribute('data-submission-id')).toBe('501')
      expect(cta.getAttribute('data-joke-id')).toBeNull()
      expect(cta.textContent).toBe('Appeal')
      expect(screen.queryByRole('link', { name: /review & appeal/i })).toBeNull()
    })

    // UXC-011: the notice opens the rejected submission (reason + appeal live there).
    it('with submission_id: links the notice to /create/<id>/view and closes the panel on click', () => {
      const onClose = vi.fn()
      notifications = [
        {
          id: 16, verb: 'joke_rejected', read: false, created_at: 'x', actor: null, joke: null,
          data: { submission_id: 501, rejection_reason: 'Too similar to an existing joke.' },
        },
      ]
      render(
        <MemoryRouter>
          <NotificationsPanel onClose={onClose} />
        </MemoryRouter>,
      )
      const link = screen.getByRole('link', { name: 'View submission' })
      expect(link.getAttribute('href')).toBe('/create/501/view')
      // 3.2 target size: the 12px text link is a 44px-tall touch target.
      expect(link.style.minHeight).toBe('44px')
      expect(screen.getByRole('button', { name: 'Mark all read' }).style.minHeight).toBe('44px')
      fireEvent.click(link)
      expect(onClose).toHaveBeenCalled()
    })

    it('quotes the rejected submission so several rejections can be told apart (SWARM-019)', () => {
      notifications = [
        {
          id: 17, verb: 'joke_rejected', read: false, created_at: 'x', actor: null, joke: null,
          data: { submission_id: 502, rejection_reason: 'Too similar.', preview: 'My calendar asked for a break…' },
        },
      ]
      render(
        <MemoryRouter>
          <NotificationsPanel onClose={() => {}} />
        </MemoryRouter>,
      )
      expect(screen.getByTestId('notification-quote').textContent).toContain('My calendar asked for a break…')
      expect(screen.getByText('Too similar.')).toBeInTheDocument()
    })

    it('without submission_id: falls back to the review-and-appeal link (older notices, no id to appeal directly from the inbox)', () => {
      notifications = [
        {
          id: 7, verb: 'joke_rejected', read: false, created_at: 'x', actor: null, joke: null,
          data: { rejection_reason: 'Too similar to an existing joke.' },
        },
      ]
      renderPanel()
      expect(screen.getByText('Your submission was rejected')).toBeTruthy()
      expect(screen.getByText('Too similar to an existing joke.')).toBeTruthy()
      const link = screen.getByRole('link', { name: /review & appeal/i })
      expect(link.getAttribute('href')).toBe('/create')
      expect(screen.queryByTestId('appeal-cta')).toBeNull()
    })

    it('graceful — a joke_rejected notification without data at all still renders (no crash)', () => {
      notifications = [
        { id: 8, verb: 'joke_rejected', read: false, created_at: 'x', actor: null, joke: null },
      ]
      renderPanel()
      expect(screen.getByText('Your submission was rejected')).toBeTruthy()
      expect(screen.getByText('It did not meet our guidelines.')).toBeTruthy()
      expect(screen.getByRole('link', { name: /review & appeal/i })).toBeTruthy()
    })
  })

  it('appeal_resolved renders a reviewed/approved notice without crashing', () => {
    notifications = [
      { id: 9, verb: 'appeal_resolved', read: false, created_at: 'x', actor: null, joke: null, data: { outcome: 'reversed' } },
    ]
    renderPanel()
    expect(screen.getByText('Your appeal was approved')).toBeTruthy()
  })

  describe('community_formed', () => {
    it('member: role-specific copy and a link to the community', () => {
      notifications = [
        {
          id: 10, verb: 'community_formed', read: false, created_at: 'x', actor: null, joke: null,
          data: { community: 'space', name: 'Space', emoji: '🚀', role: 'member' },
        },
      ]
      renderPanel()
      expect(screen.getByText("🚀 The Space community just formed — you're one of its first members.")).toBeTruthy()
      expect(screen.getByRole('link', { name: 'View community' }).getAttribute('href')).toBe('/communities/space')
      expect(screen.queryByTestId('appeal-cta')).toBeNull()
    })

    it('creator: tells the creator their jokes have a new audience', () => {
      notifications = [
        {
          id: 11, verb: 'community_formed', read: false, created_at: 'x', actor: null, joke: null,
          data: { community: 'puns', name: 'Puns', emoji: '🥁', role: 'creator' },
        },
      ]
      renderPanel()
      expect(screen.getByText('🥁 The Puns community just formed. Your Puns jokes have a new audience.')).toBeTruthy()
      expect(screen.getByRole('link', { name: 'View community' }).getAttribute('href')).toBe('/communities/puns')
    })

    it('clicking the community link closes the panel', () => {
      const onClose = vi.fn()
      notifications = [
        {
          id: 12, verb: 'community_formed', read: false, created_at: 'x', actor: null, joke: null,
          data: { community: 'space', name: 'Space', emoji: '🚀', role: 'member' },
        },
      ]
      render(
        <MemoryRouter>
          <NotificationsPanel onClose={onClose} />
        </MemoryRouter>,
      )
      fireEvent.click(screen.getByRole('link', { name: 'View community' }))
      expect(onClose).toHaveBeenCalled()
    })

    it('graceful — a partial payload falls back to the slug or generic copy (never "undefined")', () => {
      notifications = [
        { id: 13, verb: 'community_formed', read: false, created_at: 'x', actor: null, joke: null, data: { community: 'office-life' } },
        { id: 14, verb: 'community_formed', read: false, created_at: 'x', actor: null, joke: null },
      ]
      renderPanel()
      expect(screen.getByText("The Office Life community just formed — you're one of its first members.")).toBeTruthy()
      expect(screen.getByText('A new community just formed.')).toBeTruthy()
      const hrefs = screen.getAllByRole('link', { name: 'View community' }).map((l) => l.getAttribute('href'))
      expect(hrefs).toEqual(['/communities/office-life', '/communities'])
      expect(document.body.textContent).not.toContain('undefined')
    })
  })

  it('the local-dev mock seed notifications (joke_removed/joke_rejected/appeal_resolved) all render richer copy + CTAs', async () => {
    // Exercises the real notificationsAdapter mock seed (api-adapter.ts) end
    // to end through the panel's own mapping/rendering, not a hand-rolled
    // fixture — regresses if the seed shapes and the panel's field reads
    // (`data.reason`, `data.submission_id`, `data.outcome`, …) ever drift.
    const { notificationsAdapter } = await import('@/lib/api-adapter')
    notifications = await notificationsAdapter.list()
    renderPanel()

    // joke_removed seed: reason + deadline copy, CTA wired to the joke id
    expect(screen.getByText(/Reason: Harassment/)).toBeTruthy()
    // joke_rejected seed: rejection reason copy, CTA wired to the submission id
    expect(screen.getByText('Too similar to an existing joke.')).toBeTruthy()
    // appeal_resolved seed
    expect(screen.getByText('Your appeal was approved')).toBeTruthy()

    const ctas = screen.getAllByTestId('appeal-cta')
    expect(ctas.some((cta) => cta.getAttribute('data-joke-id') === '43')).toBe(true)
    expect(ctas.some((cta) => cta.getAttribute('data-submission-id') === '501')).toBe(true)
  })
})

// Separate suite with the real timers flushed: the panel attaches its
// outside-click / Escape listeners on the next tick (so the opening click on
// the bell does not immediately close it).
describe('NotificationsPanel — dismissal', () => {
  async function renderWithListeners(onClose: () => void) {
    const utils = render(
      <MemoryRouter>
        <NotificationsPanel onClose={onClose} />
      </MemoryRouter>,
    )
    await new Promise((r) => setTimeout(r, 0))
    return utils
  }

  it('a mousedown outside the panel closes it', async () => {
    const onClose = vi.fn()
    await renderWithListeners(onClose)
    fireEvent.mouseDown(document.body)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  // UXC-003 (P0): the Appeal Modal is portalled to <body>, outside the panel.
  // Tapping its reason textarea used to close the panel — unmounting the
  // modal — so no appeal could be sent from the bell.
  it('a mousedown inside a portalled role=dialog does not close the panel', async () => {
    const onClose = vi.fn()
    await renderWithListeners(onClose)
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    const textarea = document.createElement('textarea')
    dialog.appendChild(textarea)
    document.body.appendChild(dialog)
    try {
      fireEvent.mouseDown(textarea)
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      dialog.remove()
    }
  })

  it('Escape closes the panel', async () => {
    const onClose = vi.fn()
    await renderWithListeners(onClose)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  // A11Y-012: an Escape already handled by a dialog opened from the panel
  // (the Appeal modal marks it with preventDefault) must not close the panel.
  it('Escape with defaultPrevented does not close the panel', async () => {
    const onClose = vi.fn()
    await renderWithListeners(onClose)
    const preventer = (e: KeyboardEvent) => e.preventDefault()
    document.addEventListener('keydown', preventer, true)
    try {
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      document.removeEventListener('keydown', preventer, true)
    }
  })

  it('returns focus to the opener (the bell) when the panel closes', async () => {
    const bell = document.createElement('button')
    bell.textContent = 'Bell'
    document.body.appendChild(bell)
    bell.focus()
    try {
      const { unmount } = await renderWithListeners(vi.fn())
      // Focus moved into the panel, then the panel unmounts and focus would drop to <body>.
      screen.getByTestId('mark-all-read').focus()
      unmount()
      expect(document.activeElement).toBe(bell)
    } finally {
      bell.remove()
    }
  })

  it('moves focus into the panel when it opens', async () => {
    await renderWithListeners(vi.fn())
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Notifications' }))
  })

  it('opened with nothing focused (deep link), closing returns focus to the bell, not <body>', async () => {
    const bell = document.createElement('button')
    bell.textContent = 'Bell'
    document.body.appendChild(bell)
    ;(document.activeElement as HTMLElement | null)?.blur()
    try {
      const { unmount } = render(
        <MemoryRouter>
          <NotificationsPanel onClose={vi.fn()} returnFocusTo={{ current: bell }} />
        </MemoryRouter>,
      )
      await new Promise((r) => setTimeout(r, 0))
      expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Notifications' }))
      unmount()
      expect(document.activeElement).toBe(bell)
    } finally {
      bell.remove()
    }
  })

  it('a mousedown on a modal scrim (while a modal is open) does not close the panel', async () => {
    const onClose = vi.fn()
    await renderWithListeners(onClose)
    const scrim = document.createElement('div')
    scrim.setAttribute('role', 'presentation')
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    dialog.setAttribute('aria-modal', 'true')
    scrim.appendChild(dialog)
    document.body.appendChild(scrim)
    try {
      fireEvent.mouseDown(scrim)
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      scrim.remove()
    }
  })

  it('a scrim tap that already closed its modal does not also close the panel', async () => {
    const onClose = vi.fn()
    await renderWithListeners(onClose)
    // Real sequence: the Modal scrim's own mousedown handler closes (removes)
    // the dialog before the event reaches the panel's document listener.
    const scrim = document.createElement('div')
    scrim.setAttribute('data-modal-scrim', '')
    scrim.addEventListener('mousedown', () => {
      scrim.innerHTML = ''
    })
    scrim.appendChild(Object.assign(document.createElement('div'), { role: 'dialog' }))
    document.body.appendChild(scrim)
    try {
      fireEvent.mouseDown(scrim)
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      scrim.remove()
    }
  })
})

// C-13 regression: the panel is non-modal, so Tab can leave it. Leaving it for
// the page must close it (keyboard parity with an outside click); otherwise a
// later Escape closed an off-focus panel and focus never went back to the bell.
describe('NotificationsPanel — focus leaving the panel', () => {
  function setup(bell?: HTMLElement) {
    const onClose = vi.fn()
    render(
      <MemoryRouter>
        <NotificationsPanel onClose={onClose} returnFocusTo={bell ? { current: bell } : undefined} />
      </MemoryRouter>,
    )
    return { onClose, panel: screen.getByRole('dialog', { name: 'Notifications' }) }
  }

  it('closes when focus moves to an element on the page behind', () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    try {
      const { onClose, panel } = setup()
      fireEvent.blur(panel, { relatedTarget: outside })
      expect(onClose).toHaveBeenCalledTimes(1)
    } finally {
      outside.remove()
    }
  })

  it('Tab onto the page closes the panel and leaves focus where it went, not on the bell', async () => {
    const bell = document.createElement('button')
    const outside = document.createElement('button')
    document.body.append(bell, outside)
    function Harness() {
      const [open, setOpen] = useState(true)
      // A browser flushes a blur-triggered close synchronously, inside the
      // blur event, while activeElement is still <body>; flushSync mirrors that.
      return open ? <NotificationsPanel onClose={() => flushSync(() => setOpen(false))} returnFocusTo={{ current: bell }} /> : null
    }
    try {
      render(
        <MemoryRouter>
          <Harness />
        </MemoryRouter>,
      )
      const panel = screen.getByRole('dialog', { name: 'Notifications' })
      expect(document.activeElement).toBe(panel)
      // Browser order for a Tab: focus leaves (activeElement is <body>), the
      // focusout fires with the destination as relatedTarget, then focus lands.
      panel.blur()
      act(() => {
        fireEvent.blur(panel, { relatedTarget: outside })
      })
      expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument()
      // Closing must not pull focus back to the bell mid-Tab (that swallowed the Tab).
      expect(document.activeElement).not.toBe(bell)
    } finally {
      bell.remove()
      outside.remove()
    }
  })

  it('stays open when focus moves within the panel', () => {
    const { onClose, panel } = setup()
    fireEvent.blur(panel, { relatedTarget: screen.getByTestId('mark-all-read') })
    expect(onClose).not.toHaveBeenCalled()
  })

  it('stays open when focus moves back to the bell', () => {
    const bell = document.createElement('button')
    document.body.appendChild(bell)
    try {
      const { onClose, panel } = setup(bell)
      fireEvent.blur(panel, { relatedTarget: bell })
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      bell.remove()
    }
  })

  it('stays open when focus moves into a dialog opened from the panel (Appeal)', () => {
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    const field = document.createElement('textarea')
    dialog.appendChild(field)
    document.body.appendChild(dialog)
    try {
      const { onClose, panel } = setup()
      fireEvent.blur(panel, { relatedTarget: field })
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      dialog.remove()
    }
  })

  it('stays open when focus goes nowhere (window blur, tap on plain text)', () => {
    const { onClose, panel } = setup()
    fireEvent.blur(panel, { relatedTarget: null })
    expect(onClose).not.toHaveBeenCalled()
  })
})
