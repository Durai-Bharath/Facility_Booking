import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { studentRequests } from '../../lib/requests'
import { pdfFileError } from '../../lib/pdfFile'
import Button from '../../components/ui/Button'
import Dialog from '../../components/ui/Dialog'
import Notice from '../../components/ui/Notice'
import { Field, SelectField, TextField } from '../../components/ui/Field'
import { submitEvent } from './api'
import { barSegment, countOverlapping, freeStarts, validEnds } from './eventSlots'

/**
 * The window that books a facility for an event on a date, or requests it (CSEA). usage and pending are the
 * facility's from GET /admin/usage-status; times ({ startTime, endTime }) are filled in at the start.
 * onSent receives what was sent, with `confirmed`.
 */
export default function EventDialog({ facility, date, times, usage = [], pending = [], onClose, onSent, onChanged }) {
  const { user } = useAuth()
  const direct = user.role !== ROLES.CSEA
  return (
    <Dialog
      size="lg" title={`${direct ? 'Book' : 'Request'} ${facility.name}`} onClose={onClose}
      description={[formatDate(date), facility.capacity && `${facility.capacity} seats`, facility.location].filter(Boolean).join(' · ')}
    >
      <EventDetails
        name={facility.name} date={date} times={times} usage={usage} pending={pending} direct={direct} pdfRequired={user.role !== ROLES.ADMIN}
        onSent={onSent} onChanged={onChanged} onCancel={onClose}
      />
    </Dialog>
  )
}

const EMPTY = { startTime: '', endTime: '', eventName: '', pdf: null }

function problemsWith({ startTime, endTime, eventName, pdf }, pdfRequired) {
  return Object.fromEntries(Object.entries({
    startTime: startTime ? '' : 'Choose a start time.',
    endTime: endTime ? '' : 'Choose an end time.',
    eventName: eventName.trim() ? '' : 'Enter the event name.',
    pdf: pdf || pdfRequired ? pdfFileError(pdf) : '',
  }).filter(([, message]) => message))
}

/** Time, event name and PDF for the chosen facility and date. */
function EventDetails({ name, date, times, usage, pending, direct, pdfRequired, onSent, onChanged, onCancel }) {
  const [values, setValues] = useState({ ...EMPTY, ...times })
  const [errors, setErrors] = useState({})
  const [sending, setSending] = useState(false)
  const set = changes => setValues(v => ({ ...v, ...changes }))
  const { startTime, endTime } = values
  const starts = freeStarts(usage, date)
  const overlapping = startTime && endTime ? countOverlapping(pending, startTime, endTime) : 0

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = problemsWith(values, pdfRequired)
    setErrors(problems)
    if (Object.keys(problems).length) return
    const body = new FormData()
    const fields = { facilityName: name, date, startTime, endTime, eventName: values.eventName.trim() }
    for (const [key, value] of Object.entries(fields)) body.append(key, value)
    if (values.pdf) body.append('pdf', values.pdf)
    setSending(true)
    try {
      const { status } = await submitEvent(body)
      onSent({ ...fields, confirmed: status === 'accepted' })
    } catch (err) {
      setErrors({ form: getErrorMessage(err, direct ? 'Could not book the facility.' : 'Could not send the request.') })
      setSending(false)
    }
    onChanged()
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {errors.form && <Notice kind="error">{errors.form}</Notice>}
      <DayBar bookings={usage} pending={pending} />
      {starts.length === 0
        ? <Notice kind="warning">No free time is left in {name} on this date.</Notice>
        : (
          <div className="grid grid-cols-2 gap-4">
            <SelectField
              label="Start time" required value={startTime} error={errors.startTime} placeholder="Choose"
              onChange={e => set({ startTime: e.target.value, endTime: '' })}
              options={starts.map(t => ({ value: t, label: t }))}
            />
            <SelectField
              label="End time" required value={endTime} error={errors.endTime} placeholder={startTime ? 'Choose' : 'Pick a start first'} disabled={!startTime}
              onChange={e => set({ endTime: e.target.value })}
              options={(startTime ? validEnds(startTime, usage) : []).map(t => ({ value: t, label: t }))}
              hint={startTime ? 'Only times before the next booking are offered.' : undefined}
            />
          </div>
        )}
      {overlapping > 0 && (
        <Notice kind="warning" role="status">
          {studentRequests(overlapping)} {overlapping === 1 ? 'overlaps' : 'overlap'} this time.{' '}
          {direct ? 'Your booking goes first and rejects them.' : 'The administrator can accept only one of them.'}
        </Notice>
      )}
      <TextField label="Event name" required maxLength={200} value={values.eventName} onChange={e => set({ eventName: e.target.value })} error={errors.eventName} />
      <Field label="Supporting PDF" required={pdfRequired} error={errors.pdf} hint={`PDF only, up to 2 MB.${pdfRequired ? '' : ' Optional.'}`}>
        {field => (
          <input type="file" accept="application/pdf" onChange={e => set({ pdf: e.target.files[0] || null })} className="block w-full text-sm file:mr-3 file:h-9 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:font-semibold file:text-slate-800 hover:file:bg-slate-200" {...field} />
        )}
      </Field>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={sending}>Cancel</Button>
        <Button type="submit" loading={sending} disabled={starts.length === 0}>{direct ? 'Book for event' : 'Send request'}</Button>
      </div>
    </form>
  )
}

const byStart = (a, b) => a.startTime.localeCompare(b.startTime)
const ranges = rows => [...rows].sort(byStart).map(r => `${r.startTime}–${r.endTime}`).join(', ')

/** The day 08:00–17:00: classes and bookings shaded, pending requests in yellow. The same is listed as text. */
function DayBar({ bookings, pending }) {
  const segment = (row, index, colour) => {
    const { left, width } = barSegment(row.startTime, row.endTime)
    return <span key={`${colour}${row.startTime}${index}`} className={`absolute inset-y-0 ${colour}`} style={{ left: `${left}%`, width: `${width}%` }} />
  }
  return (
    <div>
      <div className="relative h-3 overflow-hidden rounded-full bg-green-100" aria-hidden="true">
        {pending.map((r, i) => segment(r, i, 'bg-amber-300'))}
        {bookings.map((r, i) => segment(r, i, 'bg-slate-500'))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500" aria-hidden="true"><span>08:00</span><span>12:30</span><span>17:00</span></div>
      <p className="mt-2 text-sm text-slate-700">{bookings.length === 0 ? 'No bookings yet on this date.' : `Already booked: ${ranges(bookings)}`}</p>
      {pending.length > 0 && <p className="text-sm text-amber-900">Student requests waiting: {ranges(pending)}</p>}
    </div>
  )
}
