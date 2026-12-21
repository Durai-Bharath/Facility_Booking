import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { navItemsFor, routeFor } from '../../app/routes'
import { roleLabel } from '../../constants/roles'
import ErrorBoundary from '../../app/ErrorBoundary'
import LoadingSpinner from '../ui/LoadingSpinner'
import logo from '../../assets/logo.png'

const APP_NAME = 'Facility Booking'

/**
 * The frame around every signed-in page: header, menu and main area. Rendered once, so the menu
 * keeps its state while moving between pages. On wide screens the menu is always shown; on small
 * screens it is a drawer, closed by default.
 */
export default function AppLayout() {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const items = navItemsFor(user.role)
  const route = routeFor(pathname)

  useEffect(() => {
    document.title = route ? `${route.title} · ${APP_NAME}` : APP_NAME
  }, [route])

  // Close the drawer after navigating.
  useEffect(() => { setMenuOpen(false) }, [pathname])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = e => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  return (
    <div className="min-h-screen bg-beige-50">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[1200] focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:shadow">
        Skip to content
      </a>

      <header className="fixed inset-x-0 top-0 z-[700] flex h-16 items-center gap-3 border-b border-slate-200 bg-white px-4 shadow-sm">
        <button
          type="button"
          className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary lg:hidden"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="main-menu"
          onClick={() => setMenuOpen(o => !o)}
        >
          <span aria-hidden="true" className="text-2xl leading-none">☰</span>
        </button>
        <img src={logo} alt="" className="h-9 w-9 object-contain" />
        <span className="font-bold text-slate-900">{APP_NAME}</span>
        <div className="ml-auto text-right leading-tight">
          <p className="text-sm font-semibold text-slate-900">{user.userId}</p>
          <p className="text-xs text-slate-500">{roleLabel(user.role)}</p>
        </div>
      </header>

      {menuOpen && <div className="fixed inset-0 z-[800] bg-black/30 lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <nav
        id="main-menu"
        aria-label="Main menu"
        className={`fixed bottom-0 left-0 top-16 z-[900] flex w-60 flex-col bg-slate-900 px-3 py-4 transition-transform duration-200 lg:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <ul className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {items.map(item => (
            <li key={item.path}>
              <NavLink
                to={item.path}
                className={({ isActive }) => `block rounded-lg px-4 py-2.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${isActive ? 'bg-primary text-white' : 'text-slate-200 hover:bg-slate-800'}`}
              >
                {item.label}
              </NavLink>
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => logout()}
          className="mt-4 rounded-lg bg-slate-800 py-2.5 text-sm font-semibold text-white hover:bg-red-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          Sign out
        </button>
      </nav>

      <main id="main" tabIndex={-1} className="px-4 pb-12 pt-24 focus:outline-none lg:pl-64 lg:pr-8">
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<LoadingSpinner message="Loading page..." />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  )
}
