import { useMemo, useState } from 'react'
import { getErrorMessage } from '../../../lib/errors'
import { useApi } from '../../../hooks/useApi'
import { useConfirm, useToast } from '../../../components/ui/feedback'
import Button from '../../../components/ui/Button'
import Card from '../../../components/ui/Card'
import DataTable from '../../../components/ui/DataTable'
import Dialog from '../../../components/ui/Dialog'
import FilterChips from '../../../components/ui/FilterChips'
import Notice from '../../../components/ui/Notice'
import PageHeader from '../../../components/layout/PageHeader'
import { SelectField, TextField } from '../../../components/ui/Field'
import { EmptyState, QueryView } from '../../../components/ui/States'
import { addFacility, deleteFacility, getFacilities, updateFacility } from '../api'
import { FACILITY_TYPES, HAS_DETAILS, describeDetails, detailsErrors, detailsFromForm, typeLabel } from './facilityTypes'

const NO_DETAILS = { location: '', capacity: '', features: '' }

/** Add facilities (including auditoriums, Q13), edit hall and auditorium details, stop bookings, delete. */
export default function FacilitiesPage() {
  const query = useApi(getFacilities, [])
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader description="Everything people can book or request. Halls and auditoriums show their details to requesters." />
      <AddFacilityForm onAdded={query.reload} />
      <QueryView
        query={query}
        loadingMessage="Loading facilities..."
        errorTitle="Could not load facilities"
        isEmpty={list => list.length === 0}
        empty={<EmptyState title="No facilities yet">Add the first one above.</EmptyState>}
      >
        {list => <FacilityList facilities={list} onChanged={query.reload} />}
      </QueryView>
    </div>
  )
}

function DetailsFields({ values, errors, onChange }) {
  const set = key => e => onChange({ ...values, [key]: e.target.value })
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <TextField label="Location" maxLength={200} value={values.location} onChange={set('location')} placeholder="e.g. Block A" />
      <TextField label="Capacity (seats)" type="number" inputMode="numeric" min={1} value={values.capacity} onChange={set('capacity')} error={errors.capacity} />
      <TextField label="Features" value={values.features} onChange={set('features')} error={errors.features} hint="Separate with commas" placeholder="AC, Projector" />
    </div>
  )
}

function AddFacilityForm({ onAdded }) {
  const toast = useToast()
  const [name, setName] = useState('')
  const [type, setType] = useState('room')
  const [bookable, setBookable] = useState(true)
  const [details, setDetails] = useState(NO_DETAILS)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const withDetails = HAS_DETAILS.includes(type)

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = { ...(withDetails ? detailsErrors(details) : {}) }
    if (!name.trim()) problems.name = 'Enter a facility name.'
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await addFacility({ name: name.trim(), type, bookable, ...(withDetails ? detailsFromForm(details) : {}) })
      toast.success(`${name.trim()} added.`)
      setName('')
      setDetails(NO_DETAILS)
      onAdded()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Could not add the facility.') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title="Add a facility">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <Notice kind="error">{errors.form}</Notice>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[2fr_1fr]">
          <TextField label="Name" required maxLength={100} value={name} onChange={e => setName(e.target.value)} error={errors.name} />
          <SelectField label="Type" value={type} onChange={e => setType(e.target.value)} options={FACILITY_TYPES} />
        </div>
        {withDetails && <DetailsFields values={details} errors={errors} onChange={setDetails} />}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-800">
            <input type="checkbox" checked={bookable} onChange={e => setBookable(e.target.checked)} className="h-4 w-4" />
            Can be booked now
          </label>
          <Button type="submit" loading={saving}>Add facility</Button>
        </div>
      </form>
    </Card>
  )
}

function FacilityList({ facilities, onChanged }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [busyId, setBusyId] = useState(null)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)

  const chips = useMemo(() => [
    { value: 'all', label: 'All', count: facilities.length },
    ...FACILITY_TYPES.map(t => ({ value: t.value, label: t.label, count: facilities.filter(f => f.type === t.value).length })),
  ], [facilities])
  const term = search.trim().toLowerCase()
  const shown = facilities
    .filter(f => (filter === 'all' || f.type === filter) && (!term || f.name.toLowerCase().includes(term)))
    .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name))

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
      message: 'It is removed from the booking pages. A facility with future bookings, timetabled classes or open requests can\'t be deleted: stop its bookings instead.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok) run(f._id, () => deleteFacility(f._id), `${f.name} deleted.`, 'Could not delete the facility.')
  }

  const columns = [
    { key: 'name', label: 'Name', className: 'font-medium' },
    { key: 'type', label: 'Type', render: f => typeLabel(f.type) },
    { key: 'details', label: 'Details', render: f => describeDetails(f) || <span className="text-slate-400">—</span> },
    { key: 'bookable', label: 'Bookings', render: f => (f.bookable ? 'Open' : <span className="font-medium text-amber-800">Stopped</span>) },
    {
      key: 'actions', label: <span className="sr-only">Actions</span>,
      render: f => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          {HAS_DETAILS.includes(f.type) && (
            <Button size="sm" variant="ghost" disabled={busyId !== null} onClick={() => setEditing(f)} aria-label={`Edit details of ${f.name}`}>Edit</Button>
          )}
          <Button size="sm" variant="ghost" loading={busyId === f._id} disabled={busyId !== null} onClick={() => toggle(f)} aria-label={`${f.bookable ? 'Stop' : 'Allow'} bookings for ${f.name}`}>
            {f.bookable ? 'Stop bookings' : 'Allow bookings'}
          </Button>
          <Button size="sm" variant="danger-ghost" disabled={busyId !== null} onClick={() => remove(f)} aria-label={`Delete ${f.name}`}>Delete</Button>
        </div>
      ),
    },
  ]

  return (
    <section aria-labelledby="facility-list" className="space-y-4">
      <h2 id="facility-list" className="section-title">All facilities</h2>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <FilterChips label="Facility type" options={chips} value={filter} onChange={setFilter} />
        <TextField label="Search by name" labelHidden type="search" placeholder="Search by name" value={search} onChange={e => setSearch(e.target.value)} className="md:w-64" />
      </div>
      {shown.length === 0
        ? <EmptyState title="No facilities match">Try another type or search.</EmptyState>
        : <DataTable columns={columns} rows={shown} rowKey={f => f._id} caption="Facilities" />}
      {editing && <EditDetailsDialog facility={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged() }} />}
    </section>
  )
}

function EditDetailsDialog({ facility, onClose, onSaved }) {
  const toast = useToast()
  const [values, setValues] = useState({
    location: facility.location || '',
    capacity: facility.capacity ? String(facility.capacity) : '',
    features: (facility.features || []).join(', '),
  })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const save = async e => {
    e.preventDefault()
    const problems = detailsErrors(values)
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await updateFacility(facility._id, detailsFromForm(values))
      toast.success(`${facility.name} updated.`)
      onSaved()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Could not save the details.') })
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Details of ${facility.name}`} description="Shown to people requesting this venue." onClose={onClose} size="lg">
      <form onSubmit={save} noValidate className="space-y-4">
        {errors.form && <Notice kind="error">{errors.form}</Notice>}
        <DetailsFields values={values} errors={errors} onChange={setValues} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Save details</Button>
        </div>
      </form>
    </Dialog>
  )
}
