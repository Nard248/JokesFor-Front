import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, Outlet } from 'react-router'
import { ScrollToTop } from './ScrollToTop'

function makeRouter(initial: string) {
  return createMemoryRouter(
    [
      {
        element: (
          <>
            <ScrollToTop />
            <Outlet />
          </>
        ),
        children: [
          { path: '/create', element: <div>studio</div> },
          { path: '/create/:id', element: <div>editor</div> },
        ],
      },
    ],
    { initialEntries: [initial] },
  )
}

describe('ScrollToTop', () => {
  const scrollTo = vi.fn()
  beforeEach(() => {
    scrollTo.mockClear()
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo
  })

  it('scrolls to the top when a navigation changes the path (editor → Studio)', async () => {
    const router = makeRouter('/create/12')
    render(<RouterProvider router={router} />)
    scrollTo.mockClear()
    await act(() => router.navigate('/create'))
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('keeps the scroll position when only the search params change', async () => {
    const router = makeRouter('/create')
    render(<RouterProvider router={router} />)
    scrollTo.mockClear()
    await act(() => router.navigate('/create?tab=drafts'))
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('leaves back/forward to the browser', async () => {
    const router = makeRouter('/create')
    render(<RouterProvider router={router} />)
    await act(() => router.navigate('/create/12'))
    scrollTo.mockClear()
    await act(() => router.navigate(-1))
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
