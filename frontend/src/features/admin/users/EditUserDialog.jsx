import { useState } from 'react'
import { useAuth } from '../../../app/auth'
import { ROLES, roleLabel } from '../../../constants/roles'
import { getErrorMessage } from '../../../lib/errors'
import { useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import Dialog from '../../../components/ui/Dialog'
import Notice from '../../../components/ui/Notice'
import { TextField } from '../../../components/ui/Field'
import ClassPicker from '../../timetable/ClassPicker'
import { updateUser } from '../api'
import { roleFieldErrors, roleFields } from './userForm'

/** Change a user's name, email or a student rep's class. */
export default function EditUserDialog({ user, programs, onClose, onSaved }) {
  const { user: me, setName } = useAuth()
  const toast = useToast()
  const [values, setValues] = useState({
    email: user.email, name: user.name || '', programId: user.programId || '', year: user.year ? String(user.year) : '', batch: user.batch || '',
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const save = async e => {
    e.preventDefault()
    const problems = roleFieldErrors(values, user.role, programs)
    if (!values.email.trim()) problems.email = 'Enter an email address.'
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await updateUser(user.userId, { email: values.email.trim(), ...roleFields(values, user.role, programs) })
      if (user.userId === me.userId) setName(values.name.trim())
      toast.success(`${user.userId} saved.`)
      onSaved()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Could not save the user.') })
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Edit ${user.userId}`} description={roleLabel(user.role)} onClose={onClose} size="lg">
      <form onSubmit={save} noValidate className="space-y-4">
        {errors.form && <Notice kind="error">{errors.form}</Notice>}
        {user.role === ROLES.STUDENT_REP && <ClassPicker programs={programs} value={values} errors={errors} onChange={cls => setValues(v => ({ ...v, ...cls }))} />}
        <TextField label="Name" required maxLength={100} value={values.name} error={errors.name} onChange={e => setValues(v => ({ ...v, name: e.target.value }))} />
        <TextField label="Email" type="email" required value={values.email} error={errors.email} onChange={e => setValues(v => ({ ...v, email: e.target.value }))} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Save</Button>
        </div>
      </form>
    </Dialog>
  )
}
