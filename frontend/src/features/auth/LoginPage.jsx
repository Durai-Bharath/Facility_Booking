import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { FORGOT_PASSWORD_PATH } from '../../app/routes'
import { getErrorMessage } from '../../lib/errors'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { TextField } from '../../components/ui/Field'
import AuthLayout from './AuthLayout'

export default function LoginPage() {
  const { login, notice } = useAuth()
  const passwordReset = useLocation().state?.passwordReset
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
    <AuthLayout title="Sign in" description="Use the User ID and password given by your administrator.">
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {passwordReset && !error && <Notice kind="success" role="status">Your password was changed. Sign in with the new one.</Notice>}
        {(error || (notice && !passwordReset)) && (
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
      <p className="mt-6 text-sm"><Link to={FORGOT_PASSWORD_PATH}>Forgot password?</Link></p>
    </AuthLayout>
  )
}
