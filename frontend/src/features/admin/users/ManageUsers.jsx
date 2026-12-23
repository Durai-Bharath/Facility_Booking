import { useState } from 'react'
import { useAuth } from '../../../app/auth'
import { ALL_ROLES, ROLES, roleLabel } from '../../../constants/roles'
import { getErrorMessage } from '../../../lib/errors'
import { useConfirm, useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import DataTable from '../../../components/ui/DataTable'
import Dialog from '../../../components/ui/Dialog'
import Notice from '../../../components/ui/Notice'
import { SelectField, TextField } from '../../../components/ui/Field'
import { EmptyState, QueryView } from '../../../components/ui/States'
import { MAX_PASSWORD } from '../../account/validation'
import { deleteUser, deleteUsers, resetUserPassword } from '../api'
import EditUserDialog from './EditUserDialog'

const DELETE_EFFECT = 'Their future bookings are released and their open requests withdrawn. Booking history is kept. Faculty who are still in a class timetable can\'t be deleted.'

export default function ManageUsers({ query, programs }) {
  const { user: me } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [role, setRole] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState(false)
  const [resetting, setResetting] = useState(null)
  const [editing, setEditing] = useState(null)

  const removeOne = async userId => {
    const ok = await confirm({ title: `Delete user ${userId}?`, message: DELETE_EFFECT, confirmLabel: 'Delete user', danger: true })
    if (!ok) return
    setBusy(true)
    try {
      const res = await deleteUser(userId)
      toast.success(res?.message || `${userId} deleted.`)
      setSelected(s => { const n = new Set(s); n.delete(userId); return n })
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the user.'))
    } finally {
      setBusy(false)
      query.reload()
    }
  }

  const removeSelected = async () => {
    const ids = [...selected]
    const ok = await confirm({ title: `Delete ${ids.length} user(s)?`, message: `${ids.join(', ')}. ${DELETE_EFFECT}`, confirmLabel: 'Delete users', danger: true })
    if (!ok) return
    setBusy(true)
    try {
      const res = await deleteUsers(ids)
      if (res.deleted.length) toast.success(`Deleted: ${res.deleted.join(', ')}`)
      if (res.failed.length) toast.error(`Not deleted: ${res.failed.map(f => `${f.userId} (${f.reason})`).join(', ')}`)
      setSelected(new Set())
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the users.'))
    } finally {
      setBusy(false)
      query.reload()
    }
  }

  return (
    <QueryView query={query} loadingMessage="Loading users..." errorTitle="Could not load users">
      {users => {
        const term = search.trim().toLowerCase()
        const shown = users.filter(u => (!role || u.role === role) && (!term || u.userId.toLowerCase().includes(term) || [u.email, u.name, u.classLabel].some(v => (v || '').toLowerCase().includes(term))))
        const selectable = shown.filter(u => u.userId !== me.userId).map(u => u.userId)
        const allChecked = selectable.length > 0 && selectable.every(id => selected.has(id))
        const toggleAll = () => setSelected(s => {
          const n = new Set(s)
          selectable.forEach(id => (allChecked ? n.delete(id) : n.add(id)))
          return n
        })
        const toggle = id => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

        const columns = [
          {
            key: 'select',
            label: <input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label="Select all shown users" className="h-4 w-4" />,
            render: u => (u.userId === me.userId ? null : (
              <input type="checkbox" checked={selected.has(u.userId)} onChange={() => toggle(u.userId)} aria-label={`Select ${u.userId}`} className="h-4 w-4" />
            )),
          },
          { key: 'userId', label: 'User ID', className: 'font-medium', render: u => <>{u.userId}{u.userId === me.userId && <span className="ml-1 text-xs text-slate-500">(you)</span>}</> },
          { key: 'role', label: 'Role', render: u => roleLabel(u.role) },
          { key: 'name', label: 'Name', render: u => u.name || <span className="font-medium text-amber-800">No name yet</span> },
          { key: 'class', label: 'Class', render: u => u.classLabel || (u.role === ROLES.STUDENT_REP ? <span className="font-medium text-amber-800">No class yet</span> : <span className="text-slate-400">—</span>) },
          { key: 'email', label: 'Email', className: 'text-slate-600' },
          {
            key: 'actions', label: <span className="sr-only">Actions</span>,
            render: u => (
              <div className="flex justify-end gap-1 whitespace-nowrap">
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(u)} aria-label={`Edit ${u.userId}`}>Edit</Button>
                {u.userId !== me.userId && <>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setResetting(u.userId)} aria-label={`Set new password for ${u.userId}`}>Set password</Button>
                <Button size="sm" variant="danger-ghost" disabled={busy} onClick={() => removeOne(u.userId)} aria-label={`Delete ${u.userId}`}>Delete</Button>
                </>}
              </div>
            ),
          },
        ]

        return (
          <div className="mx-auto flex max-w-5xl flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <TextField label="Search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="ID, name, class or email" className="w-56" />
                <SelectField label="Role" value={role} onChange={e => setRole(e.target.value)} placeholder="All roles" options={ALL_ROLES.map(r => ({ value: r, label: roleLabel(r) }))} className="w-44" />
                <p className="pb-2 text-sm text-slate-600" aria-live="polite">{shown.length} user{shown.length !== 1 ? 's' : ''}</p>
              </div>
              {selected.size > 0 && <Button variant="danger" loading={busy} onClick={removeSelected}>Delete selected ({selected.size})</Button>}
            </div>
            {shown.length === 0
              ? <EmptyState title="No users match" />
              : <DataTable columns={columns} rows={shown} rowKey={u => u.userId} caption="Users" rowClassName={u => (selected.has(u.userId) ? '!bg-red-50' : '')} />}
            {editing && <EditUserDialog user={editing} programs={programs} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); query.reload() }} />}
            {resetting && <ResetPasswordDialog userId={resetting} onClose={() => setResetting(null)} />}
          </div>
        )
      }}
    </QueryView>
  )
}

/** Admin sets a new password for another user (Q14). Their other sessions end; no email is sent. */
function ResetPasswordDialog({ userId, onClose }) {
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const submit = async e => {
    e.preventDefault()
    const problems = {}
    if (!password) problems.password = 'Enter a new password.'
    else if (password.length > MAX_PASSWORD) problems.password = `Use at most ${MAX_PASSWORD} characters.`
    if (password && repeat !== password) problems.repeat = 'The two passwords do not match.'
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      const res = await resetUserPassword(userId, password)
      toast.success(res?.message || `New password set for ${userId}.`)
      onClose()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Could not set the password.') })
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Set a new password for ${userId}`} description="They are signed out everywhere and must use this password next time. Tell them the new password yourself; no email is sent." onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {errors.form && <Notice kind="error">{errors.form}</Notice>}
        <TextField label="New password" type="password" autoComplete="new-password" required maxLength={MAX_PASSWORD} value={password} onChange={e => setPassword(e.target.value)} error={errors.password} />
        <TextField label="Repeat new password" type="password" autoComplete="new-password" required value={repeat} onChange={e => setRepeat(e.target.value)} error={errors.repeat} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Set password</Button>
        </div>
      </form>
    </Dialog>
  )
}
