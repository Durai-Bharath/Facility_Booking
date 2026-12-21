import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { navItemsFor } from '../../app/routes'
import { roleLabel } from '../../constants/roles'

/**
 * Interim landing page: a welcome and a shortcut to each page the role can open (from the route
 * config). The earlier version showed made-up counts and buttons that did nothing. What the home
 * page should really show is open question Q11, for Phase 5.
 */
export default function HomePage() {
  const { user } = useAuth()
  const shortcuts = navItemsFor(user.role).filter(item => item.path !== '/home')

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-bold text-slate-900">
        Welcome, <span className="text-primary">{user.userId}</span>
      </h1>
      <p className="mt-2 text-slate-600">Signed in as {roleLabel(user.role)}. Choose what you want to do.</p>

      <ul className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shortcuts.map(item => (
          <li key={item.path}>
            <Link
              to={item.path}
              className="block rounded-xl border border-slate-200 bg-white p-5 font-semibold text-slate-800 shadow-sm transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            >
              {item.label} <span aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
