import { DiscoveryPicker } from '@/features/discovery/DiscoveryPicker'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Bell, Plus, Home, Compass, Search, Bookmark, User, LogIn, ChevronDown, type LucideIcon } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { profileKeys } from '@/features/profile'
import { accountIdentityAdapter } from '@/lib/api-adapter'
import { useStreak } from '@/features/streak'
import { useUnseenSubmissionChange } from '@/features/create/store'
import { useUnreadCount } from '@/features/notifications'
import { useBreakpoint } from '@/hooks/useBreakpoint'
import { ProfileMenu } from './ProfileMenu'
import { NotificationsPanel } from './NotificationsPanel'

/**
 * FlowAppShell — top chrome for the redesigned authenticated experience.
 *
 * Used by /flow-canvas, /explore, /search, /library, … Provides logo + nav +
 * streak + bell + avatar. Replaces the legacy Layout for these pages.
 *
 * Responsive (Phase 1 foundation — see Docs/RESPONSIVE.md):
 *   • Desktop (≥1024): full top nav (all destinations) + streak chip.
 *   • Tablet (640–1023): same top nav, tighter gaps/padding, streak hidden so
 *     the right-side actions never overflow. Wraps cleanly if still tight.
 *   • Mobile (<640): top nav is replaced by a fixed BOTTOM TAB BAR of the
 *     primary destinations; the header keeps the logo + a compact action
 *     cluster. <main> gets bottom padding so content clears the bar.
 *
 * The shell's <main> is the app's fluid content container: centered, capped at
 * CONTENT_MAX_WIDTH, with a 16–24 px responsive gutter. Global horizontal-scroll
 * protection lives in index.css (`html { overflow-x: hidden }`).
 *
 * Falls back gracefully for anonymous users: default avatar, no streak shown.
 */
export type FlowNavKey =
  | 'today' | 'explore' | 'communities' | 'search' | 'trending' | 'daily' | 'favorites' | 'library' | 'studio'

interface FlowAppShellProps {
  /** The page's section. The highlighted nav item is derived from the URL
   *  (see activeFromPath); this is only a fallback for routes the table does
   *  not know, and it decides the language-picker scope. */
  active?: FlowNavKey
  children: React.ReactNode
  /** Hide the streak chip (e.g. for pages where it's irrelevant) */
  hideStreak?: boolean
  /** Show the "Joke languages" picker. Defaults to true only on the reading
   *  surfaces the selection scopes (see SCOPED_SURFACES); a page outside them
   *  whose content is scoped (e.g. a pack) opts in explicitly. */
  showContentSelection?: boolean
}

/** Desktop / tablet top nav. */
const NAV_ITEMS: ReadonlyArray<readonly [FlowNavKey, string, string]> = [
  ['today', 'Today', '/flow-canvas'],
  ['explore', 'Explore', '/explore'],
  ['communities', 'Communities', '/communities'],
  ['search', 'Search', '/search'],
  ['trending', 'Trending', '/trending'],
  ['daily', 'Daily', '/daily'],
  // "Saved" (D-05): the one destination for the one verb, Save. The route
  // stays /library. No Favorites item: /favorites redirects here.
  ['library', 'Saved', '/library'],
]
/** Creator Studio — shown to signed-in accounts (anyone can start creating). */
const STUDIO_ITEM: readonly [FlowNavKey, string, string] = ['studio', 'Studio', '/create']

/** Reading surfaces whose content the joke-language selection scopes. Every
 *  other surface (Studio and the editor, Communities, Favorites, Library,
 *  account pages) hides the picker so it never implies a filter that does not
 *  apply. */
const SCOPED_SURFACES: ReadonlySet<FlowNavKey> = new Set<FlowNavKey>(['today', 'explore', 'search', 'trending', 'daily'])

/** Mobile bottom tab bar — the five primary destinations. The last tab swaps
 *  to "Sign in" for anonymous users (mirrors the desktop header CTA). */
type TabKey = FlowNavKey | 'profile' | 'signin'
interface BottomTab {
  key: TabKey
  label: string
  to: string
  Icon: LucideIcon
}
const BOTTOM_TABS_BASE: ReadonlyArray<BottomTab> = [
  { key: 'today', label: 'Today', to: '/flow-canvas', Icon: Home },
  { key: 'explore', label: 'Explore', to: '/explore', Icon: Compass },
  { key: 'search', label: 'Search', to: '/search', Icon: Search },
  { key: 'library', label: 'Saved', to: '/library', Icon: Bookmark },
]
const PROFILE_TAB: BottomTab = { key: 'profile', label: 'Profile', to: '/profile', Icon: User }
const SIGNIN_TAB: BottomTab = { key: 'signin', label: 'Sign in', to: '/login', Icon: LogIn }
/** Where "Today" goes for an anonymous reader (/flow-canvas needs an account). */
const ANON_TODAY_HREF = '/daily'

/** The section a route belongs to. `null` = a known route that belongs to no
 *  nav item (pack, creator profile, a joke opened from a non-nav surface);
 *  `undefined` = a route this table does not know, so the page's `active`
 *  prop decides. */
type ActiveKey = FlowNavKey | 'profile'
const PATH_SECTIONS: ReadonlyArray<readonly [string, ActiveKey | null]> = [
  ['/flow-canvas', 'today'],
  ['/explore', 'explore'],
  ['/communities', 'communities'],
  ['/search', 'search'],
  ['/trending', 'trending'],
  ['/daily', 'daily'],
  ['/library', 'library'],
  ['/collections', 'library'],
  ['/favorites', 'library'],
  ['/create', 'studio'],
  ['/profile', 'profile'],
  ['/settings', 'profile'],
  ['/packs', null],
  ['/creators', null],
]
/** `/jokes/:id?source=…` → the surface the joke was opened from. */
const JOKE_SOURCE_SECTIONS: Readonly<Record<string, ActiveKey>> = {
  explore: 'explore',
  search: 'search',
  trending: 'trending',
  daily: 'daily',
  saved: 'library',
}

/** One winner for the current route, derived from the URL alone (pages used to
 *  pass `active`, which lit Library on Settings and Today on every joke). */
function activeFromPath(pathname: string, search: string): ActiveKey | null | undefined {
  if (pathname === '/jokes' || pathname.startsWith('/jokes/')) {
    const source = new URLSearchParams(search).get('source') ?? ''
    return JOKE_SOURCE_SECTIONS[source] ?? null
  }
  for (const [prefix, key] of PATH_SECTIONS) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return key
  }
  return undefined
}

/** Phone tab bar has no Trending/Daily tab: they light their parent tab. */
const MOBILE_TAB_PARENT: Partial<Record<ActiveKey, TabKey>> = { trending: 'explore', daily: 'today' }

/** Desktop cap for the fluid content container. */
const CONTENT_MAX_WIDTH = 1200
/** Horizontal gutter of <main>: never under 16 px (phone header padding). */
const MAIN_GUTTER = 'clamp(16px, 2vw, 24px)'
/** Height reserved under mobile content so nothing hides behind the tab bar. */
const MOBILE_BOTTOM_CLEARANCE = 'calc(64px + env(safe-area-inset-bottom))'

type OpenMenu = 'profile' | 'notifications' | 'more' | null

/** Below this width the full top nav (8 items for a signed-in account) wrapped
 *  to two rows (119 px header at 1024–1280), so the secondary destinations fold
 *  into a "More" menu. */
const NAV_FOLD_BELOW = 1366
const FOLDED_NAV_KEYS: ReadonlySet<FlowNavKey> = new Set<FlowNavKey>(['communities', 'trending', 'daily'])
/** Narrow tablets (640–799) cannot fit the logo wordmark, five links and the
 *  action cluster in one row: the wordmark becomes screen-reader-only and
 *  Studio (also reachable from the "+" button) folds into More as well. */
const NARROW_NAV_BELOW = 800
const NARROW_FOLDED_NAV_KEYS: ReadonlySet<FlowNavKey> = new Set<FlowNavKey>([...FOLDED_NAV_KEYS, 'studio'])

type NavItem = readonly [FlowNavKey, string, string]

function navLinkStyle(isCurrent: boolean, compact: boolean): React.CSSProperties {
  return {
    color: isCurrent ? '#1A1A1A' : '#52525B',
    fontFamily: 'var(--font-display)',
    fontWeight: 600,
    fontSize: compact ? 13 : 14,
    textDecoration: 'none',
    padding: compact ? '6px 10px' : '8px 14px',
    borderRadius: 9999,
    background: isCurrent ? '#fff' : 'transparent',
    border: isCurrent ? '1px solid #E9E8E7' : '1px solid transparent',
    whiteSpace: 'nowrap',
  }
}

/** "More" disclosure for the folded nav items: a button + a list of links.
 *  Closes on outside click, Escape (focus returns to the button) or a pick. */
function MoreNavMenu({ items, current, open, compact, onToggle, onClose }: {
  items: ReadonlyArray<NavItem>
  current: ActiveKey | null
  open: boolean
  compact: boolean
  onToggle: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const currentItem = items.find(([key]) => key === current)
  const holdsCurrent = currentItem !== undefined

  useEffect(() => {
    if (!open) return
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose()
        buttonRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        style={{ ...navLinkStyle(holdsCurrent, compact), display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}
      >
        More
        {/* The highlight alone told screen readers nothing (3.4 location). */}
        {currentItem && <span className="sr-only">{`, current page: ${currentItem[1]}`}</span>}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <ul
          id={panelId}
          className="dropdown-enter"
          style={{
            position: 'absolute', top: 'calc(100% + 8px)', left: 0, zIndex: 50, minWidth: 180,
            margin: 0, padding: 6, listStyle: 'none', background: '#fff', border: '1px solid #E9E8E7',
            borderRadius: 14, boxShadow: '0 16px 40px rgba(15, 14, 18, 0.14)',
          }}
        >
          {items.map(([key, label, to]) => (
            <li key={key}>
              <Link
                to={to}
                aria-current={current === key ? 'page' : undefined}
                onClick={onClose}
                style={{ ...navLinkStyle(current === key, false), display: 'flex', alignItems: 'center', minHeight: 44, borderRadius: 10 }}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function FlowAppShell({ active, children, hideStreak, showContentSelection }: FlowAppShellProps) {
  const showPicker = showContentSelection ?? (active !== undefined && SCOPED_SURFACES.has(active))
  const { user, isAuthenticated } = useAuth()
  const { isMobile, isTablet, isDesktop, width } = useBreakpoint()
  // Real streak data — only fetched if authenticated (hook handles unauth gracefully).
  const { data: streak } = useStreak()
  const streakDays = streak?.current_count ?? 0
  // Avatar initial from the chosen name only. New accounts have an empty
  // first_name and username = email, so the old username fallback put the
  // email's first letter in the avatar; with no name we show an icon instead.
  // Same cache key as usePublicIdentity, so a rename updates the avatar.
  const { data: identity } = useQuery({
    queryKey: profileKeys.identity(),
    queryFn: () => accountIdentityAdapter.get(),
    staleTime: 1000 * 60 * 5,
    enabled: isAuthenticated,
  })
  const chosenName = (identity?.display_name || user?.first_name || '').trim()
  const initial = chosenName ? Array.from(chosenName)[0].toUpperCase() : null
  // Always call unconditionally (hooks rules); hook is safe when no drafts exist.
  const hasUnseenChange = useUnseenSubmissionChange()
  const { data: unreadCount = 0 } = useUnreadCount()

  // Pathname becomes the React key for <main>. When the user navigates between
  // FlowAppShell-wrapped pages, React would normally reuse the <main> element
  // (same parent, same tag) and only diff its children — meaning the .page-enter
  // animation wouldn't re-fire. Keying by pathname forces a fresh mount per
  // route, which restarts the CSS animation. Costs ~one extra mount/unmount.
  const { pathname, search } = useLocation()
  const inAccountArea = /^\/(profile|settings)(\/|$)/.test(pathname)
  // White gap + ink ring: visible on the purple avatar and the page behind it.
  const restingAvatarShadow = inAccountArea ? '0 0 0 2px #fff, 0 0 0 4px #1A1A1A' : 'none'
  const fromPath = activeFromPath(pathname, search)
  const current: ActiveKey | null = fromPath === undefined ? (active ?? null) : fromPath

  // Mutually-exclusive dropdown state. Click bell or avatar → open one,
  // close the other. Outside-click + Escape closes (handled by each panel).
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null)
  const bellRef = useRef<HTMLButtonElement>(null)
  const toggle = (which: Exclude<OpenMenu, null>) =>
    setOpenMenu((prev) => (prev === which ? null : which))
  const closeMenu = () => setOpenMenu(null)

  // Deep link `?notifications=open` (from /notifications: e-mailed notices,
  // the support page) opens the notifications panel once, then drops the
  // param so a refresh or Back does not reopen it. The panel is opened while
  // rendering (state adjusted from a prop change), the URL in an effect.
  const navigate = useNavigate()
  const deepLinkNotifications = isAuthenticated && new URLSearchParams(search).get('notifications') === 'open'
  const [deepLinkHandled, setDeepLinkHandled] = useState(false)
  if (deepLinkNotifications !== deepLinkHandled) {
    setDeepLinkHandled(deepLinkNotifications)
    if (deepLinkNotifications) setOpenMenu('notifications')
  }
  useEffect(() => {
    if (!deepLinkNotifications) return
    const params = new URLSearchParams(search)
    params.delete('notifications')
    const rest = params.toString()
    navigate({ pathname, search: rest ? `?${rest}` : '' }, { replace: true })
  }, [deepLinkNotifications, pathname, search, navigate])

  const showStreak = !hideStreak && isAuthenticated && streakDays > 0 && isDesktop

  // Today (/flow-canvas) is a signed-in page; an anonymous reader tapping it
  // was bounced to /login. Anonymous Today is the public daily joke instead,
  // so the separate Daily item would be a duplicate and is dropped.
  const bottomTabs: ReadonlyArray<BottomTab> = [
    ...BOTTOM_TABS_BASE.map((tab) => (tab.key === 'today' && !isAuthenticated ? { ...tab, to: ANON_TODAY_HREF } : tab)),
    isAuthenticated ? PROFILE_TAB : SIGNIN_TAB,
  ]
  const navItems: ReadonlyArray<NavItem> = isAuthenticated
    ? [...NAV_ITEMS, STUDIO_ITEM]
    : NAV_ITEMS.filter(([key]) => key !== 'daily').map(([key, label, to]) =>
        key === 'today' ? ([key, label, ANON_TODAY_HREF] as const) : ([key, label, to] as const),
      )
  const currentNav: ActiveKey | null = !isAuthenticated && current === 'daily' ? 'today' : current
  const foldNav = !isMobile && width < NAV_FOLD_BELOW
  const narrowNav = !isMobile && width < NARROW_NAV_BELOW
  const folded = narrowNav ? NARROW_FOLDED_NAV_KEYS : FOLDED_NAV_KEYS
  const inlineNavItems = foldNav ? navItems.filter(([key]) => !folded.has(key)) : navItems
  const moreNavItems = foldNav ? navItems.filter(([key]) => folded.has(key)) : []
  const currentTab: TabKey | null = current === null ? null : (MOBILE_TAB_PARENT[current] ?? current)
  const tabIsActive = (tab: BottomTab): boolean => tab.key === currentTab

  return (
    <>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: isMobile ? '12px 16px' : isTablet ? '14px 20px' : '18px 32px',
          borderBottom: '1px solid #E9E8E7',
          background: 'rgba(255, 255, 255, 0.6)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          position: 'sticky',
          top: 0,
          zIndex: 5,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: isDesktop ? 36 : 16, minWidth: 0 }}>
          <Link
            to="/"
            style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: '#1A1A1A' }}
          >
            <img src="/Logos/appicon_purple.svg" alt="" style={{ width: 32, height: 32, borderRadius: 8 }} />
            <span
              className={narrowNav ? 'sr-only' : undefined}
              style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 18, letterSpacing: '-0.01em' }}
            >
              JokesFor
            </span>
          </Link>
          {/* Desktop / tablet top nav — hidden on mobile (bottom tab bar takes over). */}
          {!isMobile && (
            <nav
              aria-label="Main"
              style={{ display: 'flex', alignItems: 'center', gap: isTablet ? 2 : 4, flexWrap: 'nowrap', minWidth: 0 }}
            >
              {inlineNavItems.map(([key, label, to]) => (
                <Link
                  key={key}
                  to={to}
                  aria-current={currentNav === key ? 'page' : undefined}
                  style={navLinkStyle(currentNav === key, isTablet)}
                >
                  {label}
                </Link>
              ))}
              {moreNavItems.length > 0 && (
                <MoreNavMenu
                  items={moreNavItems}
                  current={currentNav}
                  open={openMenu === 'more'}
                  compact={isTablet}
                  onToggle={() => toggle('more')}
                  onClose={closeMenu}
                />
              )}
            </nav>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 14, flexShrink: 0 }}>
          {showStreak && (
            <span className="streak-chip streak-chip-enter">
              <span className="dot">🔥</span>
              {streakDays}-day streak
            </span>
          )}
          {isAuthenticated ? (
            <>
              {/* Create / submit a joke */}
              <div style={{ position: 'relative', display: 'inline-flex' }}>
                <Link
                  to="/create"
                  className="btn-flow-ghost"
                  aria-label={hasUnseenChange ? 'Submit a joke (new submission status update)' : 'Submit a joke'}
                  title="Submit a joke"
                  style={{ height: 44, width: 44, padding: 0, borderRadius: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', color: '#1A1A1A' }}
                >
                  <Plus size={16} />
                </Link>
                {/* Decorative: the status update is announced in the + link's name. */}
                {isAuthenticated && hasUnseenChange && (
                  <span
                    data-testid="creator-dot"
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 4,
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: '#6A1CF6',
                      border: '1.5px solid #fff',
                      pointerEvents: 'none',
                    }}
                  />
                )}
              </div>

              {/* Notifications */}
              <div style={{ position: 'relative' }}>
                <button
                  ref={bellRef}
                  type="button"
                  className="btn-flow-ghost"
                  aria-label="Notifications"
                  aria-haspopup="dialog"
                  aria-expanded={openMenu === 'notifications'}
                  onClick={() => toggle('notifications')}
                  style={{ height: 44, width: 44, padding: 0, borderRadius: 12 }}
                >
                  <Bell size={16} />
                </button>
                {unreadCount > 0 && (
                  <span
                    aria-label={`${unreadCount} unread notifications`}
                    data-testid="unread-badge"
                    style={{
                      position: 'absolute', top: 2, right: 2, minWidth: 16, height: 16,
                      padding: '0 4px', borderRadius: 8, background: '#6A1CF6', color: '#fff',
                      fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center',
                      justifyContent: 'center', pointerEvents: 'none',
                    }}
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
                {openMenu === 'notifications' && (
                  <NotificationsPanel onClose={() => setOpenMenu(null)} returnFocusTo={bellRef} />
                )}
              </div>

              {/* Profile / account. On account pages (/profile, /settings…) the
                  header has no nav item to mark, so the avatar carries the
                  "you are here" cue on tablet/desktop (3.4 active nav state). */}
              <div style={{ position: 'relative' }}>
                <button
                  type="button"
                  data-current={inAccountArea || undefined}
                  aria-label={inAccountArea ? 'Account menu (you are in your account)' : 'Account menu'}
                  aria-haspopup="menu"
                  aria-expanded={openMenu === 'profile'}
                  onClick={() => toggle('profile')}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: '#6A1CF6',
                    color: '#fff',
                    border: 0,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: 'var(--font-display)',
                    fontWeight: 800,
                    transition: 'box-shadow 0.12s ease, transform 0.12s ease',
                    boxShadow: openMenu === 'profile' ? '0 0 0 4px #F2E9FF' : restingAvatarShadow,
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.boxShadow = '0 0 0 4px #F2E9FF')}
                  onMouseLeave={(e) => {
                    if (openMenu !== 'profile') e.currentTarget.style.boxShadow = restingAvatarShadow
                  }}
                >
                  {initial ?? <User size={18} aria-hidden="true" />}
                </button>
                {openMenu === 'profile' && <ProfileMenu onClose={() => setOpenMenu(null)} />}
              </div>
            </>
          ) : (
            // Anonymous: header CTA on tablet/desktop; on mobile the bottom
            // tab bar carries the "Sign in" tab instead.
            !isMobile && (
              <Link
                to="/login"
                className="btn-flow-primary"
                style={{ textDecoration: 'none', display: 'inline-flex', whiteSpace: 'nowrap' }}
              >
                Sign in
              </Link>
            )
          )}
        </div>
      </header>
      {showPicker && <DiscoveryPicker />}

      <main
        key={pathname}
        className="page-enter"
        style={{
          width: '100%',
          maxWidth: CONTENT_MAX_WIDTH,
          marginLeft: 'auto',
          marginRight: 'auto',
          boxSizing: 'border-box',
          // Responsive gutter: 16 px on phones (in line with the 16 px header
          // padding; the old 0 px floor left content 7–8 px from the edge),
          // growing to 24 px on wide screens.
          paddingLeft: MAIN_GUTTER,
          paddingRight: MAIN_GUTTER,
          // Clear the fixed mobile tab bar.
          paddingBottom: isMobile ? MOBILE_BOTTOM_CLEARANCE : undefined,
        }}
      >
        {children}
      </main>

      {/* Mobile bottom tab bar — real <nav> with labeled links + visible focus. */}
      {isMobile && (
        <nav className="flow-tabbar" aria-label="Primary">
          {bottomTabs.map((tab) => {
            const activeTab = tabIsActive(tab)
            const { Icon } = tab
            return (
              <Link
                key={tab.key}
                to={tab.to}
                className="flow-tab"
                aria-current={activeTab ? 'page' : undefined}
              >
                <Icon size={22} strokeWidth={activeTab ? 2.4 : 2} aria-hidden="true" />
                <span>{tab.label}</span>
              </Link>
            )
          })}
        </nav>
      )}

      {/* Local button styles — duplicated across Flow* pages, kept here so
          the shell renders cleanly even if a page forgot to inline them. */}
      <style>{`
        .btn-flow-primary {
          height: 48px; padding: 0 24px; border: 0; border-radius: 9999px;
          font-family: var(--font-sans); font-weight: 700; font-size: 15px;
          background: #6A1CF6; color: #fff; cursor: pointer;
          display: inline-flex; align-items: center; gap: 8px;
          transition: background 0.12s ease, transform 0.12s ease;
        }
        .btn-flow-primary:hover { background: #5D00E4; }
        .btn-flow-primary:active { transform: translateY(1px); }
        .btn-flow-primary:disabled { opacity: 0.5; cursor: not-allowed; }

        .btn-flow-ghost {
          height: 40px; padding: 0 16px; border: 1px solid #E9E8E7; border-radius: 9999px;
          font-family: var(--font-sans); font-weight: 600; font-size: 13px;
          background: transparent; color: #1A1A1A; cursor: pointer;
          display: inline-flex; align-items: center; gap: 6px;
          transition: background 0.12s ease;
        }
        .btn-flow-ghost:hover { background: #F4F2EE; }

        .btn-flow-reward {
          height: 52px; padding: 0 24px; border: 0; border-radius: 9999px;
          font-family: var(--font-sans); font-weight: 700; font-size: 15px;
          background: #1A1A1A; color: #CAFD00; cursor: pointer;
          display: inline-flex; align-items: center; gap: 8px;
          transition: background 0.12s ease, transform 0.12s ease;
        }
        .btn-flow-reward:hover { background: #000; }
        .btn-flow-reward:active { transform: translateY(1px); }

        /* Mobile bottom tab bar. */
        .flow-tabbar {
          /* Sit ABOVE the consent banner rather than under it. The banner is
             fixed at bottom:0 with z-index 9999, so at 375x812 it covered the
             whole tab bar and a first-time visitor could not tap any nav item.
             --consent-h is 0px once consent is decided (see ConsentBanner). */
          position: fixed; left: 0; right: 0; bottom: var(--consent-h, 0px); z-index: 40;
          display: flex; align-items: stretch; justify-content: space-around;
          background: rgba(255, 255, 255, 0.92);
          backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
          border-top: 1px solid #E9E8E7;
          padding-bottom: env(safe-area-inset-bottom);
        }
        .flow-tab {
          flex: 1 1 0; min-width: 0; min-height: 44px;
          display: flex; flex-direction: column; align-items: center; justify-content: center;
          gap: 3px; padding: 8px 4px 6px;
          text-decoration: none; color: #6B7280;
          font-family: var(--font-display); font-weight: 600; font-size: 11px;
          transition: color 0.12s ease;
        }
        .flow-tab[aria-current="page"] { color: #6A1CF6; }
        .flow-tab:focus-visible {
          outline: 2px solid #6A1CF6; outline-offset: -2px; border-radius: 10px;
        }
      `}</style>
    </>
  )
}
