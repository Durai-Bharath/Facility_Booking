import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { FORGOT_PASSWORD_PATH, LOGIN_PATH } from '../../app/routes'
import { getErrorMessage } from '../../lib/errors'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { TextField } from '../../components/ui/Field'
import { MAX_PASSWORD } from '../account/validation'
import AuthLayout from './AuthLayout'
import { confirmPasswordReset } from './api'

/** The page a reset link opens. The token is in the address after '#', which is never sent to a server. */
export default function ResetPasswordPage() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const { hash } = useLocation()
  const token = new URLSearchParams(hash.slice(1)).get('token')
  const [form, setForm] = useState({ next: '', repeat: '' })
  const [errors, setErrors] = useState({})
  const [linkInvalid, setLinkInvalid] = useState(!token)
  const [saving, setSaving] = useState(false)
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))

  const submit = async e => {
    e.preventDefault()
    const problems = {}
    if (!form.next) problems.next = 'Enter a new password.'
    if (form.next && form.repeat !== form.next) problems.repeat = 'The two passwords do not match.'
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await confirmPasswordReset(token, form.next)
      if (user) logout() // the old session has just stopped working
      navigate(LOGIN_PATH, { replace: true, state: { passwordReset: true } })
    } catch (err) {
      if (['RESET_LINK_INVALID', 'VALIDATION_ERROR'].includes(err.response?.data?.code)) setLinkInvalid(true)
      else setErrors({ form: getErrorMessage(err, 'Could not set the new password. Please try again.') })
      setSaving(false)
    }
  }

  if (linkInvalid) {
    return (
      <AuthLayout title="This link doesn't work">
        <Notice kind="error" role="alert">It has expired, was already used, or is incomplete.</Notice>
        <p className="mt-6 text-sm"><Link to={FORGOT_PASSWORD_PATH}>Ask for a new link</Link> · <Link to={LOGIN_PATH}>Back to sign in</Link></p>
      </AuthLayout>
    )
  }
  return (
    <AuthLayout title="Choose a new password" description="You will be signed out everywhere and can sign in with the new password.">
      <form onSubmit={submit} noValidate className="space-y-5">
        {errors.form && <Notice kind="error" role="alert">{errors.form}</Notice>}
        <TextField label="New password" type="password" autoComplete="new-password" autoFocus required maxLength={MAX_PASSWORD} value={form.next} onChange={set('next')} error={errors.next} />
        <TextField label="Repeat new password" type="password" autoComplete="new-password" required value={form.repeat} onChange={set('repeat')} error={errors.repeat} />
        <Button type="submit" loading={saving} className="w-full">Set new password</Button>
      </form>
    </AuthLayout>
  )
}
