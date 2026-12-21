import { useState } from 'react'
import logo from '../../assets/logo.png'
import { useAuth } from '../../app/auth'
import { getErrorMessage } from '../../lib/errors'

const FEATURES = [
  ['📚', 'Classroom Booking'],
  ['💻', 'Laboratory Reservation'],
  ['🎥', 'Projector Booking'],
  ['🏛', 'Auditorium & Hall Requests'],
]

const INPUT = 'w-full rounded-xl border border-gray-300 px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500'

export default function LoginPage() {
  const { login, notice } = useAuth()
  const [userId, setUserId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    if (!userId.trim() || !password) {
      setError('Please enter both User ID and Password.')
      return
    }
    setError('')
    setLoading(true)
    try {
      // On success the router leaves this page (see SignedOutOnly in App.jsx).
      await login(userId.trim(), password)
    } catch (err) {
      setError(getErrorMessage(err, 'Login failed. Please try again.'))
      setLoading(false)
    }
  }

  const message = error || notice

  return (
    <div className="flex min-h-screen">
      <div className="relative hidden flex-col justify-center overflow-hidden bg-slate-900 px-16 text-white md:flex md:w-1/2">
        <div className="absolute left-0 top-0 h-full w-full" aria-hidden="true">
          <div className="absolute -left-20 -top-20 h-72 w-72 rounded-full bg-blue-700 opacity-20" />
          <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-indigo-600 opacity-20" />
        </div>
        <div className="relative z-10">
          <img src={logo} alt="Anna University" className="mb-8 h-24" />
          <p className="text-5xl font-bold">Anna University</p>
          <p className="mt-4 text-2xl text-slate-300">Facility Booking System</p>
          <p className="mt-8 text-lg leading-8 text-slate-400">Book and manage university facilities easily and efficiently.</p>
          <ul className="mt-14 space-y-7">
            {FEATURES.map(([icon, text]) => (
              <li key={text} className="flex items-center gap-4">
                <span className="text-3xl" aria-hidden="true">{icon}</span>
                <span className="text-lg">{text}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <main className="flex w-full items-center justify-center bg-slate-100 px-4 md:w-1/2">
        <form onSubmit={handleSubmit} noValidate className="w-full max-w-md rounded-3xl bg-white px-8 py-10 shadow-2xl sm:px-10">
          <h1 className="text-center text-3xl font-bold text-slate-800">Welcome back</h1>
          <p className="mb-8 mt-2 text-center text-gray-500">Sign in to continue</p>

          <div className="mb-5">
            <label htmlFor="login-user" className="mb-2 block font-semibold text-slate-700">User ID</label>
            <input
              id="login-user" type="text" autoComplete="username" autoFocus
              value={userId} onChange={e => setUserId(e.target.value)}
              placeholder="Enter your User ID" className={INPUT}
            />
          </div>
          <div className="mb-6">
            <label htmlFor="login-password" className="mb-2 block font-semibold text-slate-700">Password</label>
            <input
              id="login-password" type="password" autoComplete="current-password"
              value={password} onChange={e => setPassword(e.target.value)}
              placeholder="Enter your password" className={INPUT}
            />
          </div>

          {message && (
            <div role="alert" className={`mb-5 rounded-xl p-3 text-center ${error ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
              {message}
            </div>
          )}

          <button
            type="submit" disabled={loading}
            className="w-full rounded-xl bg-blue-700 py-3 font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </main>
    </div>
  )
}
