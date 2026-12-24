import { Suspense, useEffect, useId, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { DEVELOPED_BY_PATH, navItemsFor } from '../../app/routes'
import { usePageTitle } from '../../app/usePageTitle'
import { roleLabel } from '../../constants/roles'
import ErrorBoundary from '../../app/ErrorBoundary'
import LoadingSpinner from '../ui/LoadingSpinner'
import logo from '../../assets/logo.png'

const APP_NAME = 'Facility Booking'

const linkClass = ({ isActive }) =>
  `flex items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-200' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
  }`

/**
 * The frame around every signed-in page: header, menu and main area. Rendered once, so the menu
 * keeps its state while moving between pages. On wide screens the menu is always shown; on small
 * screens it is a drawer, closed by default. The current page is marked with aria-current.
 */
export default function AppLayout() {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const items = navItemsFor(user.role)
  const title = usePageTitle()

  useEffect(() => {
    document.title = title ? `${title} · ${APP_NAME}` : APP_NAME
  }, [title])

  // Close the drawer after navigating.
  useEffect(() => { setMenuOpen(false) }, [pathname])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = e => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-toast focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow-overlay">
        Skip to content
      </a>

      <header className="fixed inset-x-0 top-0 z-header flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-3 sm:px-4">
        <button
          type="button"
          className="-ml-1 flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 lg:hidden"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="main-menu"
          onClick={() => setMenuOpen(o => !o)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
        <img src={logo} alt="" width="32" height="32" className="h-8 w-8" />
        <span className="font-semibold text-slate-900">{APP_NAME}</span>
        <div className="ml-auto min-w-0 text-right leading-tight">
          <p className="truncate text-sm font-semibold text-slate-900">{user.name || user.userId}</p>
          <p className="truncate text-xs text-slate-600">{[user.name && user.userId, roleLabel(user.role)].filter(Boolean).join(' · ')}</p>
        </div>
      </header>

      {menuOpen && <div className="fixed inset-0 z-drawer bg-slate-900/30 lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <nav
        id="main-menu"
        aria-label="Main menu"
        className={`fixed bottom-0 left-0 top-14 z-drawer flex w-64 flex-col border-r border-slate-200 bg-white px-3 py-4 transition-transform duration-200 lg:translate-x-0 ${menuOpen ? 'translate-x-0 shadow-overlay' : '-translate-x-full'}`}
      >
        <ul className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {items.map(item => (item.items
            ? <MenuGroup key={item.label} group={item} pathname={pathname} />
            : <li key={item.path}><NavLink to={item.path} className={linkClass}>{item.label}</NavLink></li>
          ))}
        </ul>
        <div className="mt-4 flex flex-col gap-1 border-t border-slate-200 pt-4">
          <NavLink to="/account" className={linkClass}>Account</NavLink>
          <button type="button" onClick={() => logout()} className="flex items-center rounded-lg px-3 py-2 text-left text-sm font-medium text-red-700 hover:bg-red-50">
            Sign out
          </button>
          <Link to={DEVELOPED_BY_PATH} className="px-3 pt-2 text-xs text-slate-500 hover:text-slate-900">Developed by</Link>
        </div>
      </nav>

      <main id="main" tabIndex={-1} className="px-4 pb-16 pt-20 focus:outline-none sm:px-6 lg:pl-72 lg:pr-8">
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<LoadingSpinner message="Loading page..." />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  )
}

/**
 * A section of the menu that opens and closes. It looks unlike a page link: an arrow in front that turns, the
 * number of pages inside while closed, and a panel around its pages while open. It opens by itself when it
 * holds the current page.
 */
function MenuGroup({ group, pathname }) {
  const id = useId()
  const holdsCurrent = group.items.some(i => i.path === pathname)
  const [open, setOpen] = useState(holdsCurrent)
  useEffect(() => { if (holdsCurrent) setOpen(true) }, [holdsCurrent])
  return (
    <li className="mt-2 border-t border-slate-200 pt-3">
      <div className={open ? 'rounded-lg bg-slate-100 pb-2' : ''}>
        <button
          type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M8 5l5 5-5 5" /></svg>
          {group.label}
          {!open && <span aria-hidden="true" className="ml-auto text-xs font-normal normal-case tracking-normal text-slate-500">{group.items.length} pages</span>}
        </button>
        <ul id={id} hidden={!open} className="mx-2 mt-1 space-y-1 pl-4">
          {group.items.map(item => <li key={item.path}><NavLink to={item.path} className={linkClass}>{item.label}</NavLink></li>)}
        </ul>
      </div>
    </li>
  )
}
