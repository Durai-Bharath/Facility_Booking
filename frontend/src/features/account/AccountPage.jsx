import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { roleLabel } from '../../constants/roles'
import PageHeader from '../../components/layout/PageHeader'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { TextField } from '../../components/ui/Field'
import { useToast } from '../../components/ui/feedback'
import { getErrorMessage } from '../../lib/errors'
import { MAX_PASSWORD, validatePasswordForm } from './validation'

const EMPTY = { current: '', next: '', confirm: '' }

/** Your account details and changing your password (docs/DECISIONS.md Q14). */
export default function AccountPage() {
  const { user, changePassword } = useAuth()
  const toast = useToast()
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))

  const submit = async e => {
    e.preventDefault()
    const problems = validatePasswordForm(form)
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await changePassword(form.current, form.next)
      setForm(EMPTY)
      toast.success('Password changed. You are still signed in here; other devices have been signed out.')
    } catch (err) {
      if (err.response?.data?.code === 'WRONG_PASSWORD') setErrors({ current: 'This is not your current password.' })
      else toast.error(getErrorMessage(err, 'Could not change your password.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader />
      <Card title="Your details">
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
          <div><dt className="text-slate-600">Name</dt><dd className="font-semibold">{user.name || 'Not set. Ask an administrator to add it.'}</dd></div>
          <div><dt className="text-slate-600">User ID</dt><dd className="font-semibold">{user.userId}</dd></div>
          <div><dt className="text-slate-600">Role</dt><dd className="font-semibold">{roleLabel(user.role)}</dd></div>
        </dl>
      </Card>

      <Card title="Change password" description="After the change, any other device signed in to your account is signed out.">
        <form onSubmit={submit} noValidate className="space-y-4">
          <TextField label="Current password" type="password" autoComplete="current-password" required value={form.current} onChange={set('current')} error={errors.current} />
          <TextField label="New password" type="password" autoComplete="new-password" required maxLength={MAX_PASSWORD} value={form.next} onChange={set('next')} error={errors.next} hint={`Up to ${MAX_PASSWORD} characters.`} />
          <TextField label="Repeat new password" type="password" autoComplete="new-password" required value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
          {user.role === 'admin' && (
            <Notice>To set a new password for someone else, use Users → Manage users.</Notice>
          )}
          <div className="flex justify-end">
            <Button type="submit" loading={saving}>Change password</Button>
          </div>
        </form>
      </Card>
    </div>
  )
}
