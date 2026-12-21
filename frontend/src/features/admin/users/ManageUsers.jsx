import { useState } from 'react'
import { useAuth } from '../../../app/auth'
import { ALL_ROLES, roleLabel } from '../../../constants/roles'
import { getErrorMessage } from '../../../lib/errors'
import { useConfirm, useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import DataTable from '../../../components/ui/DataTable'
import { EmptyState, QueryView } from '../../../components/ui/States'
import { deleteUser, deleteUsers } from '../api'

const DELETE_EFFECT = 'Their future bookings are released and their open requests withdrawn. Booking history is kept.'

export default function ManageUsers({ query }) {
  const { user: me } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [role, setRole] = useState('')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(() => new Set())
  const [busy, setBusy] = useState(false)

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
        const shown = users.filter(u => (!role || u.role === role) && (!term || u.userId.toLowerCase().includes(term) || (u.email || '').toLowerCase().includes(term)))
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
            label: <input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label="Select all shown users" className="h-4 w-4 accent-red-600" />,
            render: u => (u.userId === me.userId ? null : (
              <input type="checkbox" checked={selected.has(u.userId)} onChange={() => toggle(u.userId)} aria-label={`Select ${u.userId}`} className="h-4 w-4 accent-red-600" />
            )),
          },
          { key: 'userId', label: 'User ID', className: 'font-medium', render: u => <>{u.userId}{u.userId === me.userId && <span className="ml-1 text-xs text-slate-500">(you)</span>}</> },
          { key: 'role', label: 'Role', render: u => roleLabel(u.role) },
          { key: 'email', label: 'Email', className: 'text-slate-600' },
          {
            key: 'actions', label: 'Action',
            render: u => (u.userId === me.userId ? null : <Button size="sm" variant="danger" disabled={busy} onClick={() => removeOne(u.userId)}>Delete</Button>),
          },
        ]

        return (
          <div className="mx-auto flex max-w-4xl flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="user-search" className="text-xs font-semibold text-slate-700">Search</label>
                  <input id="user-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="User ID or email" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="user-role" className="text-xs font-semibold text-slate-700">Role</label>
                  <select id="user-role" value={role} onChange={e => setRole(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40">
                    <option value="">All roles</option>
                    {ALL_ROLES.map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}
                  </select>
                </div>
                <p className="pb-1.5 text-sm text-slate-600">{shown.length} user{shown.length !== 1 ? 's' : ''}</p>
              </div>
              {selected.size > 0 && <Button variant="danger" loading={busy} onClick={removeSelected}>Delete selected ({selected.size})</Button>}
            </div>
            {shown.length === 0
              ? <EmptyState title="No users match" />
              : <DataTable columns={columns} rows={shown} rowKey={u => u.userId} caption="Users" rowClassName={u => (selected.has(u.userId) ? '!bg-red-50' : '')} />}
          </div>
        )
      }}
    </QueryView>
  )
}
