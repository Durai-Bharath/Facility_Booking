import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LOGIN_PATH } from '../../app/routes'
import { getErrorMessage } from '../../lib/errors'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { TextField } from '../../components/ui/Field'
import AuthLayout from './AuthLayout'
import { requestPasswordReset } from './api'

/** Asks for a reset link. The answer never says whether the user ID exists. */
export default function ForgotPasswordPage() {
  const [userId, setUserId] = useState('')
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [sentFor, setSentFor] = useState('')

  const submit = async e => {
    e.preventDefault()
    const id = userId.trim()
    if (!id) { setError('Enter your User ID.'); return }
    setError('')
    setSending(true)
    try {
      await requestPasswordReset(id)
      setSentFor(id)
    } catch (err) {
      setError(getErrorMessage(err, 'Could not ask for a reset link. Please try again.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <AuthLayout title="Forgot your password?" description={sentFor ? undefined : 'Enter your User ID. We email a link for a new password to the address on your account.'}>
      {sentFor
        ? (
          <Notice kind="success" role="status" title="Check your email">
            If {sentFor} has an account, a link is on its way. It works once, for 30 minutes. Nothing after a few minutes? Look in the spam folder, or ask your administrator to check your email address.
          </Notice>
        )
        : (
          <form onSubmit={submit} noValidate className="space-y-5">
            {error && <Notice kind="error" role="alert">{error}</Notice>}
            <TextField label="User ID" type="text" autoComplete="username" autoFocus required maxLength={64} value={userId} onChange={e => setUserId(e.target.value)} />
            <Button type="submit" loading={sending} className="w-full">Email me a reset link</Button>
          </form>
        )}
      <p className="mt-6 text-sm"><Link to={LOGIN_PATH}>Back to sign in</Link></p>
    </AuthLayout>
  )
}
