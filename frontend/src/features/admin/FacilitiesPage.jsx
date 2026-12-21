import { useState } from 'react'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import DataTable from '../../components/ui/DataTable'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { addFacility, deleteFacility, getFacilities, updateFacility } from './api'

const FACILITY_TYPES = ['room', 'lab', 'projector', 'hall']
const INPUT = 'rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40'

/** Add facilities, switch whether they can be booked, and delete them. */
export default function FacilitiesPage() {
  const query = useApi(getFacilities, [])
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Facility Management" />
      <AddFacilityForm onAdded={query.reload} />
      <QueryView
        query={query}
        loadingMessage="Loading facilities..."
        errorTitle="Could not load facilities"
        isEmpty={list => list.length === 0}
        empty={<EmptyState title="No facilities yet">Add the first one above.</EmptyState>}
      >
        {list => <FacilityTable facilities={list} onChanged={query.reload} />}
      </QueryView>
    </div>
  )
}

function AddFacilityForm({ onAdded }) {
  const toast = useToast()
  const [form, setForm] = useState({ name: '', type: 'room', bookable: true })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) { setError('Enter a facility name.'); return }
    setSaving(true)
    setError('')
    try {
      await addFacility({ ...form, name })
      toast.success(`${name} added.`)
      setForm({ name: '', type: form.type, bookable: true })
      onAdded()
    } catch (err) {
      setError(getErrorMessage(err, 'Could not add the facility.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mb-8 rounded-xl bg-white p-5 shadow" aria-labelledby="add-facility">
      <h2 id="add-facility" className="mb-3 text-lg font-bold text-slate-900">Add a facility</h2>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="fac-name" className="text-sm font-semibold text-slate-700">Name <span aria-hidden="true" className="text-red-600">*</span></label>
          <input id="fac-name" required maxLength={100} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className={INPUT} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="fac-type" className="text-sm font-semibold text-slate-700">Type</label>
          <select id="fac-type" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))} className={`${INPUT} capitalize`}>
            {FACILITY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <label className="flex items-center gap-2 pb-2 text-sm text-slate-700">
          <input type="checkbox" checked={form.bookable} onChange={e => setForm(f => ({ ...f, bookable: e.target.checked }))} className="h-4 w-4 accent-primary" />
          Can be booked
        </label>
        <Button type="submit" loading={saving}>Add facility</Button>
      </div>
    </form>
  )
}

function FacilityTable({ facilities, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busyId, setBusyId] = useState(null)

  const run = async (id, action, success, failure) => {
    setBusyId(id)
    try {
      await action()
      toast.success(success)
    } catch (err) {
      toast.error(getErrorMessage(err, failure))
    } finally {
      setBusyId(null)
      onChanged()
    }
  }

  const toggle = f => run(f._id, () => updateFacility(f._id, { bookable: !f.bookable }),
    `${f.name} ${f.bookable ? 'can no longer' : 'can now'} be booked.`, 'Could not update the facility.')

  const remove = async f => {
    const ok = await confirm({
      title: `Delete ${f.name}?`,
      message: 'It is removed from the booking pages. Bookings already made for it are not cancelled.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok) run(f._id, () => deleteFacility(f._id), `${f.name} deleted.`, 'Could not delete the facility.')
  }

  const columns = [
    { key: 'name', label: 'Name', className: 'font-medium' },
    { key: 'type', label: 'Type', className: 'capitalize' },
    { key: 'bookable', label: 'Bookable', render: f => (f.bookable ? 'Yes' : 'No') },
    {
      key: 'actions', label: 'Actions',
      render: f => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" loading={busyId === f._id} disabled={busyId !== null} onClick={() => toggle(f)}>
            {f.bookable ? 'Stop bookings' : 'Allow bookings'}
          </Button>
          <Button size="sm" variant="danger" disabled={busyId !== null} onClick={() => remove(f)}>Delete</Button>
        </div>
      ),
    },
  ]
  return <DataTable columns={columns} rows={facilities} rowKey={f => f._id} caption="Facilities" />
}
