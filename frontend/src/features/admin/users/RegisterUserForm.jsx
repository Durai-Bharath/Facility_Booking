import { useState } from 'react'
import { ALL_ROLES, ROLES, roleLabel } from '../../../constants/roles'
import { getErrorMessage } from '../../../lib/errors'
import { useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import { registerUser } from '../api'

const EMPTY = { userId: '', password: '', role: ROLES.STUDENT, email: '' }
const INPUT = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40'
const FIELDS = [
  { name: 'userId', label: 'User ID', type: 'text', autoComplete: 'off', placeholder: 'e.g. faculty4' },
  { name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password', placeholder: 'At least 6 characters', minLength: 6 },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'off', placeholder: 'user@ceg.ac.in' },
]

export default function RegisterUserForm({ onDone }) {
  const toast = useToast()
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      await registerUser({ ...form, userId: form.userId.trim(), email: form.email.trim() })
      toast.success(`User ${form.userId.trim()} registered.`)
      setForm(EMPTY)
      onDone()
    } catch (err) {
      setError(getErrorMessage(err, 'Registration failed.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto flex max-w-md flex-col gap-4 rounded-xl bg-white p-6 shadow">
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {FIELDS.map(({ name, label, ...input }) => (
        <div key={name} className="flex flex-col gap-1">
          <label htmlFor={`reg-${name}`} className="text-sm font-semibold text-slate-700">{label} <span aria-hidden="true" className="text-red-600">*</span></label>
          <input id={`reg-${name}`} required value={form[name]} onChange={e => setForm(f => ({ ...f, [name]: e.target.value }))} className={INPUT} {...input} />
        </div>
      ))}
      <div className="flex flex-col gap-1">
        <label htmlFor="reg-role" className="text-sm font-semibold text-slate-700">Role</label>
        <select id="reg-role" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))} className={INPUT}>
          {ALL_ROLES.map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}
        </select>
      </div>
      <Button type="submit" loading={saving}>Register user</Button>
    </form>
  )
}
