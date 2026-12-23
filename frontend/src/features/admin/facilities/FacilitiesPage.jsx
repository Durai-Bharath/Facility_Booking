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
import { hasSeats, typeName, useFacilityTypes } from '../../../app/facilityTypes'
import Tabs from '../../../components/ui/Tabs'
import { maintenanceDates, upcomingMaintenance } from '../../../lib/maintenance'
import FacilityTypes from './FacilityTypes'
import MaintenanceDialog from './MaintenanceDialog'
import { EMPTY_FACILITY, describeDetails, detailsFromForm, facilityErrors, formFrom } from './facilityForm'

const TABS = [{ key: 'facilities', label: 'Facilities' }, { key: 'types', label: 'Facility types' }]

/** Facilities of every type, and the types themselves. */
export default function FacilitiesPage() {
  const [tab, setTab] = useState(TABS[0].key)
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader description="Everything people can book or request, and the types of facility there are." />
      <Tabs label="Manage facilities" tabs={TABS} value={tab} onChange={setTab}>
        {tab === 'facilities' ? <Facilities /> : <FacilityTypes />}
      </Tabs>
    </div>
  )
}

/** Add, edit and delete facilities of every type, and stop or allow their bookings. */
function Facilities() {
  const query = useApi(getFacilities, [])
  return (
    <div className="space-y-6">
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

function FacilityFields({ seats, values, errors, onChange }) {
  const set = key => e => onChange({ ...values, [key]: e.target.value })
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <TextField label="Name" required maxLength={100} value={values.name} onChange={set('name')} error={errors.name} />
      {seats && (
        <TextField label="Capacity (seats)" required type="number" inputMode="numeric" min={1} value={values.capacity} onChange={set('capacity')} error={errors.capacity} />
      )}
      <TextField label="Location" maxLength={200} value={values.location} onChange={set('location')} placeholder="e.g. Block A" />
      <TextField label="Features" value={values.features} onChange={set('features')} error={errors.features} hint="Separate with commas" placeholder="AC, Smart board" />
    </div>
  )
}

function AddFacilityForm({ onAdded }) {
  const toast = useToast()
  const { types } = useFacilityTypes()
  const [type, setType] = useState('room')
  const seats = hasSeats(types.find(t => t.key === type))
  const [bookable, setBookable] = useState(true)
  const [values, setValues] = useState(EMPTY_FACILITY)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = facilityErrors(values, seats)
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await addFacility({ type, bookable, ...detailsFromForm(values, seats) })
      toast.success(`${values.name.trim()} added.`)
      setValues(EMPTY_FACILITY)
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
        <SelectField label="Type" className="sm:max-w-xs" value={type} onChange={e => { setType(e.target.value); setErrors({}) }} options={types.map(t => ({ value: t.key, label: t.name }))} hint="Missing one? Add it under Facility types." />
        <FacilityFields seats={seats} values={values} errors={errors} onChange={setValues} />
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
  const { types } = useFacilityTypes()
  const [busyId, setBusyId] = useState(null)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const [closing, setClosing] = useState(null) // the facility whose maintenance is open

  const chips = useMemo(() => [
    { value: 'all', label: 'All', count: facilities.length },
    ...types.map(t => ({ value: t.key, label: t.name, count: facilities.filter(f => f.type === t.key).length })),
  ], [facilities, types])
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
      message: 'It is removed from the booking pages. A facility with future bookings, weekly classes or open requests can\'t be deleted: stop its bookings instead.',
      confirmLabel: 'Delete',
      danger: true,
    })
    if (ok) run(f._id, () => deleteFacility(f._id), `${f.name} deleted.`, 'Could not delete the facility.')
  }

  const columns = [
    { key: 'name', label: 'Name', className: 'font-medium' },
    { key: 'type', label: 'Type', render: f => typeName(types, f.type) },
    { key: 'capacity', label: 'Capacity', className: 'tabular-nums', render: f => f.capacity ?? <span className="text-slate-400">—</span> },
    { key: 'details', label: 'Details', render: f => describeDetails(f) || <span className="text-slate-400">—</span> },
    { key: 'bookable', label: 'Bookings', render: f => <BookingState facility={f} /> },
    {
      key: 'actions', label: <span className="sr-only">Actions</span>,
      render: f => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <Button size="sm" variant="ghost" disabled={busyId !== null} onClick={() => setEditing(f)} aria-label={`Edit ${f.name}`}>Edit</Button>
          <Button size="sm" variant="ghost" disabled={busyId !== null} onClick={() => setClosing(f)} aria-label={`Maintenance of ${f.name}`}>Maintenance</Button>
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
      {closing && <MaintenanceDialog facility={closing} onClose={() => setClosing(null)} onChanged={onChanged} />}
      {editing && <EditFacilityDialog facility={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged() }} />}
    </section>
  )
}

/** Whether a facility can be booked, and its next maintenance. */
function BookingState({ facility }) {
  const [next] = upcomingMaintenance(facility)
  return (
    <>
      {facility.bookable ? 'Open' : <span className="font-medium text-amber-800">Stopped</span>}
      {next && <span className="block text-xs text-amber-800" title={next.reason}>Maintenance {maintenanceDates(next)}</span>}
    </>
  )
}

function EditFacilityDialog({ facility, onClose, onSaved }) {
  const toast = useToast()
  const { types } = useFacilityTypes()
  const seats = hasSeats(types.find(t => t.key === facility.type))
  const [values, setValues] = useState(() => formFrom(facility))
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const save = async e => {
    e.preventDefault()
    const problems = facilityErrors(values, seats)
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await updateFacility(facility._id, detailsFromForm(values, seats))
      toast.success(`${values.name.trim()} updated.`)
      onSaved()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Could not save the facility.') })
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Edit ${facility.name}`} description={`${typeName(types, facility.type)}. A new name also changes in existing bookings and timetables.`} onClose={onClose} size="lg">
      <form onSubmit={save} noValidate className="space-y-4">
        {errors.form && <Notice kind="error">{errors.form}</Notice>}
        <FacilityFields seats={seats} values={values} errors={errors} onChange={setValues} />
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving}>Save</Button>
        </div>
      </form>
    </Dialog>
  )
}
