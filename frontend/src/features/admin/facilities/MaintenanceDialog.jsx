import { useState } from 'react'
import { WEEKDAY_NAMES } from '../../../constants/periods'
import { dayOfWeek, formatDate, todayStr } from '../../../lib/campusTime'
import { getErrorMessage } from '../../../lib/errors'
import { maintenanceDates, upcomingMaintenance } from '../../../lib/maintenance'
import Button from '../../../components/ui/Button'
import Dialog from '../../../components/ui/Dialog'
import Notice from '../../../components/ui/Notice'
import { TextField } from '../../../components/ui/Field'
import { addMaintenance, removeMaintenance } from '../api'

const EMPTY = { from: '', to: '', reason: '' }

function problemsWith({ from, to, reason }) {
  return {
    ...(!from ? { from: 'Choose the first day.' } : from < todayStr() && { from: 'Choose today or a later day.' }),
    ...(!to ? { to: 'Choose the last day.' } : from && to < from && { to: 'The last day is before the first.' }),
    ...(!reason.trim() && { reason: 'Say why it is closed.' }),
  }
}

/** Close a facility on some dates, and see or remove the maintenance already planned. Stays open to show what is affected. */
export default function MaintenanceDialog({ facility: initial, onClose, onChanged }) {
  const [facility, setFacility] = useState(initial)
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(null) // 'add', or the id being removed
  const [added, setAdded] = useState(null) // the last answer of the server
  const planned = upcomingMaintenance(facility)
  const set = key => e => setValues(v => ({ ...v, [key]: e.target.value }))

  const run = async (what, action, failure) => {
    setBusy(what)
    setErrors({})
    try {
      await action()
      onChanged()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, failure) })
    } finally {
      setBusy(null)
    }
  }

  const handleSubmit = e => {
    e.preventDefault()
    const problems = problemsWith(values)
    setErrors(problems)
    if (Object.keys(problems).length) return undefined
    return run('add', async () => {
      const result = await addMaintenance(facility._id, { ...values, reason: values.reason.trim() })
      setFacility(result.facility)
      setAdded(result)
      setValues(EMPTY)
    }, 'Could not save the maintenance.')
  }

  const remove = id => run(id, async () => {
    setFacility(await removeMaintenance(facility._id, id))
    setAdded(null)
  }, 'Could not remove the maintenance.')

  return (
    <Dialog size="lg" title={`Maintenance of ${facility.name}`} description="Nobody can book it on these days. It opens again by itself afterwards." onClose={onClose}>
      <div className="space-y-6">
        {added && <Affected {...added} />}
        {planned.length > 0 && (
          <section aria-labelledby="planned-maintenance">
            <h3 id="planned-maintenance" className="text-sm font-semibold text-slate-900">Planned</h3>
            <ul className="divide-y divide-slate-100 text-sm">
              {planned.map(m => (
                <li key={m._id} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{maintenanceDates(m)}</p>
                    <p className="break-words text-slate-600">{m.reason}</p>
                  </div>
                  <Button size="sm" variant="danger-ghost" loading={busy === m._id} disabled={busy !== null} onClick={() => remove(m._id)} aria-label={`Remove maintenance ${maintenanceDates(m)}`}>Remove</Button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {errors.form && <Notice kind="error">{errors.form}</Notice>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="First day" required type="date" min={todayStr()} value={values.from} onChange={set('from')} error={errors.from} />
            <TextField label="Last day" required type="date" min={values.from || todayStr()} value={values.to} onChange={set('to')} error={errors.to} />
          </div>
          <TextField label="Reason" required maxLength={200} placeholder="e.g. AC repair" value={values.reason} onChange={set('reason')} error={errors.reason} hint="Shown to people who want to book it." />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose} disabled={busy !== null}>Close window</Button>
            <Button type="submit" loading={busy === 'add'} disabled={busy !== null}>Add maintenance</Button>
          </div>
        </form>
      </div>
    </Dialog>
  )
}

/** What was already planned on the dates just closed. Nothing is cancelled automatically. */
function Affected({ affected: { bookings, requests, classes }, emailed }) {
  const lines = [
    ...bookings.map(b => `${formatDate(b.date)}, period ${b.periodNo}: booked by ${b.bookedByName}`),
    ...requests.map(r => `${formatDate(r.date)}, ${r.startTime}–${r.endTime}: ${r.title} by ${r.userName}${r.status === 'pending' ? ' (pending request)' : ''}`),
    ...classes.map(c => `${WEEKDAY_NAMES[dayOfWeek(c.dates[0])]}, period ${c.periodNo}: ${c.courseCode}, ${c.classLabel} (${c.dates.length} ${c.dates.length === 1 ? 'date' : 'dates'})`),
  ]
  if (lines.length === 0) return <Notice kind="success" role="status" title="Maintenance added.">Nothing was planned there on these days.</Notice>
  return (
    <Notice kind="warning" role="status" title="Maintenance added. This was already planned:">
      <ul className="list-disc space-y-0.5 pl-5">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
      <p className="mt-2">Nothing was cancelled.{emailed ? ' The people are being emailed.' : ''} Free bookings and events under Academic Booking if they can&apos;t stay.</p>
    </Notice>
  )
}
