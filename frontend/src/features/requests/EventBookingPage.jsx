import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { typeLabel } from '../../app/facilityTypes'
import { ROLES } from '../../constants/roles'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { pdfFileError } from '../../lib/pdfFile'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import Notice from '../../components/ui/Notice'
import PendingBadge from '../../components/ui/PendingBadge'
import PageHeader from '../../components/layout/PageHeader'
import { Field, SelectField, TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getAllFacilities, getSpecialDays, getUsage } from '../booking/api'
import { submitEvent } from './api'
import { VenueRadioGroup } from './components'
import { barSegment, countOverlapping, freeStarts, requestableDates, validEnds } from './eventSlots'

const NOTHING = { usage: [], pending: [] }

/**
 * Any facility for an event, for a continuous time range. Admins and faculty book it directly; CSEA sends a
 * request, which an admin accepts or rejects. Faculty and CSEA attach a supporting PDF.
 */
export default function EventBookingPage({ type, picker }) {
  const { user } = useAuth()
  const setup = useApi(async () => {
    const [facilities, specialDays] = await Promise.all([getAllFacilities(), getSpecialDays()])
    return {
      facilities: facilities.filter(f => f.type === type.key).sort((a, b) => a.name.localeCompare(b.name)),
      dates: requestableDates(user.role, specialDays),
    }
  }, [user.role, type.key])
  const [sent, setSent] = useState(null)
  const isAdmin = user.role === ROLES.ADMIN
  const direct = user.role !== ROLES.CSEA
  const noun = typeLabel(type).toLowerCase()

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        description={direct
          ? 'Book a facility for an event. Choose a date, a facility and a free time range; the booking is confirmed at once.'
          : 'Request a facility for an event. Choose a date, a facility and a free time range, and attach the supporting PDF. The administrator accepts or rejects it.'}
      />
      {picker}
      {sent && (
        <Notice kind="success" role="status" title={`${sent.confirmed ? 'Booked:' : 'Request sent for'} ${sent.facilityName} on ${formatDate(sent.date)}, ${sent.startTime}–${sent.endTime}.`}>
          {sent.confirmed
            ? <>See or cancel it in {isAdmin ? <Link to={`/book/${type.key}?date=${sent.date}`}>Facility Bookings</Link> : <Link to="/messages">My Event Bookings</Link>}.</>
            : <>It is waiting for approval. Follow it in <Link to="/messages">My Requests</Link>.</>}
        </Notice>
      )}
      <QueryView
        query={setup}
        loadingMessage={`Loading ${noun}...`}
        errorTitle={`Could not load the ${noun}`}
        isEmpty={d => d.facilities.length === 0 || d.dates.length === 0}
        empty={<EmptyState title={`No ${noun} available`}>{isAdmin ? 'Add one under Manage Facilities first.' : 'Ask the administrator to add one.'}</EmptyState>}
      >
        {({ facilities, dates }) => (
          <EventForm facilities={facilities} dates={dates} direct={direct} pdfRequired={!isAdmin} onSent={setSent} />
        )}
      </QueryView>
    </div>
  )
}

function EventForm({ facilities, dates, direct, pdfRequired, onSent }) {
  const [date, setDate] = useState(dates[0])
  const [name, setName] = useState(facilities.length === 1 ? facilities[0].name : '')
  const usage = useApi(() => getUsage(date), [date])

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[auto_1fr]">
      <Card title="1. Date" className="self-start" bodyClassName="p-4">
        <CampusDatePicker value={date} dates={dates} onChange={setDate} />
        <p className="mt-3 text-sm font-medium" aria-live="polite">{formatDate(date)}</p>
      </Card>
      <div className="min-w-0 space-y-6">
        <QueryView query={usage} loadingMessage="Loading what is booked..." errorTitle="Could not load what is booked on this date">
          {byName => (
            <>
              <VenueRadioGroup
                legend="2. Facility" name="facility" venues={facilities} value={name} onChange={setName}
                noteFor={f => <DayNote {...(byName[f.name] ?? NOTHING)} />}
              />
              {/* Keyed so the time choice resets when the facility or date changes. */}
              {name && (
                <TimeAndDetails
                  key={`${name}|${date}`} name={name} date={date} {...(byName[name] ?? NOTHING)}
                  direct={direct} pdfRequired={pdfRequired} onSent={onSent} onChanged={usage.reload}
                />
              )}
            </>
          )}
        </QueryView>
      </div>
    </div>
  )
}

/** On a facility's card: how full the day is, and how many requests are waiting. */
function DayNote({ usage, pending }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs">
      <span className={usage.length ? 'text-slate-600' : 'text-green-800'}>{usage.length ? `Booked ${usage.length} ${usage.length === 1 ? 'time' : 'times'} on this date` : 'Free all day'}</span>
      <PendingBadge count={pending.length} />
    </span>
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

function TimeAndDetails({ name, date, usage, pending, direct, pdfRequired, onSent, onChanged }) {
  const [values, setValues] = useState(EMPTY)
  const [errors, setErrors] = useState({})
  const [sending, setSending] = useState(false)
  const set = changes => setValues(v => ({ ...v, ...changes }))
  const { startTime, endTime } = values
  const starts = freeStarts(usage, date)
  const overlapping = startTime && endTime ? countOverlapping(pending, startTime, endTime) : 0

  const handleSubmit = async e => {
    e.preventDefault()
    const form = e.target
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
      form.reset()
      setValues(EMPTY)
    } catch (err) {
      setErrors({ form: getErrorMessage(err, direct ? 'Could not book the facility.' : 'Could not send the request.') })
    } finally {
      setSending(false)
      onChanged()
    }
  }

  return (
    <Card title={`3. Time and event: ${name}`}>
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
            {overlapping} pending {overlapping === 1 ? 'request overlaps' : 'requests overlap'} this time.{' '}
            {direct ? 'Your booking goes first and rejects them.' : 'The administrator can accept only one of them.'}
          </Notice>
        )}
        <TextField label="Event name" required maxLength={200} value={values.eventName} onChange={e => set({ eventName: e.target.value })} error={errors.eventName} />
        <Field label="Supporting PDF" required={pdfRequired} error={errors.pdf} hint={`PDF only, up to 2 MB.${pdfRequired ? '' : ' Optional.'}`}>
          {field => (
            <input type="file" accept="application/pdf" onChange={e => set({ pdf: e.target.files[0] || null })} className="block w-full text-sm file:mr-3 file:h-9 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:font-semibold file:text-slate-800 hover:file:bg-slate-200" {...field} />
          )}
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={sending} disabled={starts.length === 0}>{direct ? 'Book for event' : 'Send request'}</Button>
        </div>
      </form>
    </Card>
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
      {pending.length > 0 && <p className="text-sm text-amber-900">Pending requests: {ranges(pending)}</p>}
    </div>
  )
}
