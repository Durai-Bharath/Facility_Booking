import { useState } from 'react'
import logo from '../../assets/logo.png'
import { useAuth } from '../../app/auth'
import { getErrorMessage } from '../../lib/errors'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { TextField } from '../../components/ui/Field'

const FEATURES = ['Classrooms and laboratories', 'Projectors', 'Seminar halls and auditoriums', 'Timetables and requests in one place']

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

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-1/2 flex-col justify-center bg-brand-900 px-12 text-white md:flex lg:px-20">
        <img src={logo} alt="" width="72" height="72" className="mb-8 h-[72px] w-[72px] rounded-full bg-white p-1" />
        <p className="text-4xl font-bold tracking-tight">Anna University</p>
        <p className="mt-2 text-xl text-brand-100">Facility Booking System</p>
        <ul className="mt-10 space-y-3 text-brand-50">
          {FEATURES.map(text => (
            <li key={text} className="flex items-center gap-3">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-brand-300" />
              {text}
            </li>
          ))}
        </ul>
      </aside>

      <main className="flex w-full items-center justify-center px-4 py-10 md:w-1/2">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 md:hidden">
            <img src={logo} alt="" width="40" height="40" className="h-10 w-10" />
            <p className="font-semibold">Anna University · Facility Booking</p>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Sign in</h1>
          <p className="mt-1 text-sm text-slate-600">Use the User ID and password given by your administrator.</p>

          <form onSubmit={handleSubmit} noValidate className="mt-8 space-y-5">
            {(error || notice) && (
              <Notice kind={error ? 'error' : 'warning'} role="alert">{error || notice}</Notice>
            )}
            <TextField
              label="User ID" type="text" autoComplete="username" autoFocus required
              value={userId} onChange={e => setUserId(e.target.value)}
            />
            <TextField
              label="Password" type="password" autoComplete="current-password" required
              value={password} onChange={e => setPassword(e.target.value)}
            />
            <Button type="submit" loading={loading} className="w-full">
              {loading ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
          <p className="mt-6 text-xs text-slate-600">Forgot your password? Ask your administrator to set a new one.</p>
        </div>
      </main>
    </div>
  )
}
