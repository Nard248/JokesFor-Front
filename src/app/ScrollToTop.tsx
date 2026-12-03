import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/**
 * A new page starts at the top. Without this the router kept the previous
 * page's scroll offset, so e.g. leaving the editor after Submit or Delete
 * landed mid-way down the Studio list with the toast over the header.
 *
 * Only a change of *path* resets the scroll: search-param updates (filter
 * chips, ?q=) keep the reader's place, and back/forward (POP) is left to the
 * browser's own scroll restoration.
 */
export function ScrollToTop() {
  const { pathname } = useLocation()
  const navigationType = useNavigationType()
  const lastPath = useRef(pathname)
  useLayoutEffect(() => {
    if (lastPath.current === pathname) return
    lastPath.current = pathname
    if (navigationType === 'POP') return
    window.scrollTo(0, 0)
  }, [pathname, navigationType])
  return null
}
