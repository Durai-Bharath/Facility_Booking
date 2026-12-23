import { useState } from 'react'
import { ALL_ROLES, ROLES, roleLabel } from '../../../constants/roles'
import { getErrorMessage } from '../../../lib/errors'
import { useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import Notice from '../../../components/ui/Notice'
import { SelectField, TextField } from '../../../components/ui/Field'
import { QueryView } from '../../../components/ui/States'
import { MAX_PASSWORD } from '../../account/validation'
import ClassPicker from '../../timetable/ClassPicker'
import { registerUser } from '../api'
import { EMPTY_USER, roleFieldErrors, roleFields } from './userForm'

export default function RegisterUserForm({ programs, onDone }) {
  return (
    <QueryView query={programs} loadingMessage="Loading programs..." errorTitle="Could not load the programs">
      {list => <RegisterForm programs={list} onDone={onDone} />}
    </QueryView>
  )
}

function RegisterForm({ programs, onDone }) {
  const toast = useToast()
  const [form, setForm] = useState(EMPTY_USER)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const field = name => ({ required: true, value: form[name], error: errors[name], onChange: e => setForm(f => ({ ...f, [name]: e.target.value })) })

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = roleFieldErrors(form, form.role, programs)
    if (!form.userId.trim()) problems.userId = 'Enter a user ID.'
    if (!form.password) problems.password = 'Enter a password.'
    if (!form.email.trim()) problems.email = 'Enter an email address.'
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      const userId = form.userId.trim()
      await registerUser({ userId, password: form.password, email: form.email.trim(), role: form.role, ...roleFields(form, form.role, programs) })
      toast.success(`User ${userId} registered.`)
      // Keep the role and class: several reps of one class are often added in a row.
      setForm(f => ({ ...f, userId: '', password: '', email: '', name: '' }))
      onDone()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Registration failed.') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mx-auto flex max-w-xl flex-col gap-4 card card-body">
      {errors.form && <Notice kind="error">{errors.form}</Notice>}
      <SelectField label="Role" {...field('role')} options={ALL_ROLES.map(r => ({ value: r, label: roleLabel(r) }))} />
      {form.role === ROLES.STUDENT_REP && (
        <>
          <ClassPicker programs={programs} value={form} errors={errors} onChange={cls => setForm(f => ({ ...f, ...cls }))} />
          <p className="-mt-2 text-xs text-slate-600">A class can have several student reps. They share one timetable.</p>
        </>
      )}
      <TextField label="Name" autoComplete="off" maxLength={100} placeholder={form.role === ROLES.FACULTY ? 'e.g. Dr. John Doe' : 'e.g. Asha Kumar'} {...field('name')} />
      <TextField label="User ID" autoComplete="off" maxLength={64} {...field('userId')} />
      <TextField label="Password" type="password" autoComplete="new-password" maxLength={MAX_PASSWORD} {...field('password')} />
      <TextField label="Email" type="email" autoComplete="off" placeholder="user@ceg.ac.in" {...field('email')} />
      <Button type="submit" loading={saving}>Register user</Button>
    </form>
  )
}
