import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { BUILT_IN_TYPES } from '../../app/facilityTypes'
import { ROLES } from '../../constants/roles'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { pdfFileError } from '../../lib/pdfFile'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/layout/PageHeader'
import { Field, SelectField, TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getSpecialDays } from '../booking/api'
import { getHallSlots, getHalls, submitHallRequest } from './api'
import { VenueRadioGroup } from './components'
import { barSegment, freeStarts, requestableDates, validEnds } from './hallSlots'

const SEMINAR_HALL = BUILT_IN_TYPES.find(t => t.key === 'hall')

/**
 * A hall of one type for a continuous time range. Admins and faculty book it directly; CSEA and student reps send a request
 * with a supporting PDF, which an admin accepts or rejects (Q1).
 */
export default function HallRequestPage({ type = SEMINAR_HALL }) {
  const { user } = useAuth()
  const setup = useApi(async () => {
    const [halls, specialDays] = await Promise.all([getHalls([type.key]), getSpecialDays()])
    return { halls: halls.sort((a, b) => a.name.localeCompare(b.name)), dates: requestableDates(user.role, specialDays) }
  }, [user.role, type.key])
  const [sent, setSent] = useState(null)
  const isAdmin = user.role === ROLES.ADMIN
  const direct = isAdmin || user.role === ROLES.FACULTY

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        description={direct
          ? 'Choose a hall and a date, then book a free time range. The booking is confirmed at once.'
          : 'Choose a hall and a date, pick a free time range and send a request. The administrator accepts or rejects it.'}
      />
      {sent && (
        <Notice kind="success" role="status" title={`${sent.confirmed ? 'Booked:' : 'Request sent for'} ${sent.hall} on ${formatDate(sent.date)}, ${sent.start}–${sent.end}.`}>
          {sent.confirmed
            ? <>See or withdraw it in {isAdmin ? <Link to="/hall-usage">Hall Bookings</Link> : <Link to="/messages">My Hall Bookings</Link>}.</>
            : <>It is waiting for approval. Follow it in <Link to="/messages">My Requests</Link>.</>}
        </Notice>
      )}
      <QueryView
        query={setup}
        loadingMessage="Loading halls..."
        errorTitle="Could not load halls"
        isEmpty={d => d.halls.length === 0 || d.dates.length === 0}
        empty={<EmptyState title="No halls available">{isAdmin ? 'Add one under Manage Facilities first.' : 'Ask the administrator to add one.'}</EmptyState>}
      >
        {({ halls, dates }) => <HallRequestForm halls={halls} dates={dates} direct={direct} onSent={setSent} />}
      </QueryView>
    </div>
  )
}

function HallRequestForm({ halls, dates, direct, onSent }) {
  const [hall, setHall] = useState(halls.length === 1 ? halls[0].name : '')
  const [date, setDate] = useState(dates[0])

  return (
    <div className="space-y-6">
      <VenueRadioGroup legend="1. Choose a hall" name="hall" venues={halls} value={hall} onChange={setHall} />
      {hall && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[auto_1fr]">
          <Card title="2. Date" className="self-start" bodyClassName="p-4">
            <CampusDatePicker value={date} dates={dates} onChange={setDate} />
            <p className="mt-3 text-sm font-medium" aria-live="polite">{formatDate(date)}</p>
          </Card>
          {/* Keyed so the time choice resets when the hall or date changes. */}
          <TimeAndDetails key={`${hall}|${date}`} hall={hall} date={date} direct={direct} onSent={onSent} />
        </div>
      )}
    </div>
  )
}

function TimeAndDetails({ hall, date, direct, onSent }) {
  const bookings = useApi(() => getHallSlots(hall, date), [hall, date])
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [eventName, setEventName] = useState('')
  const [pdf, setPdf] = useState(null)
  const [errors, setErrors] = useState({})
  const [sending, setSending] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = {}
    if (!start) problems.start = 'Choose a start time.'
    if (!end) problems.end = 'Choose an end time.'
    if (!eventName.trim()) problems.eventName = 'Enter the event name.'
    const pdfProblem = direct ? '' : pdfFileError(pdf)
    if (pdfProblem) problems.pdf = pdfProblem
    setErrors(problems)
    if (Object.keys(problems).length) return
    const form = new FormData()
    form.append('hallName', hall)
    form.append('date', date)
    form.append('startTime', start)
    form.append('endTime', end)
    form.append('eventName', eventName.trim())
    if (pdf) form.append('pdf', pdf)
    setSending(true)
    try {
      const { status } = await submitHallRequest(form)
      onSent({ hall, date, start, end, confirmed: status === 'accepted' })
      e.target.reset()
      setStart('')
      setEnd('')
      setEventName('')
      setPdf(null)
      bookings.reload()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, direct ? 'Could not book the hall.' : 'Could not send the request.') })
    } finally {
      setSending(false)
    }
  }

  return (
    <Card title="3. Time and event">
      <QueryView query={bookings} loadingMessage="Loading the hall's bookings..." errorTitle="Could not load this hall's bookings">
        {taken => {
          const starts = freeStarts(taken, date)
          const ends = start ? validEnds(start, taken) : []
          return (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {errors.form && <Notice kind="error">{errors.form}</Notice>}
              <DayBar bookings={taken} />
              {starts.length === 0
                ? <Notice kind="warning">No free time is left in {hall} on this date.</Notice>
                : (
                  <div className="grid grid-cols-2 gap-4">
                    <SelectField
                      label="Start time" required value={start} error={errors.start} placeholder="Choose"
                      onChange={e => { setStart(e.target.value); setEnd('') }}
                      options={starts.map(t => ({ value: t, label: t }))}
                    />
                    <SelectField
                      label="End time" required value={end} error={errors.end} placeholder={start ? 'Choose' : 'Pick a start first'} disabled={!start}
                      onChange={e => setEnd(e.target.value)}
                      options={ends.map(t => ({ value: t, label: t }))}
                      hint={start ? 'Only times before the next booking are offered.' : undefined}
                    />
                  </div>
                )}
              <TextField label="Event name" required maxLength={200} value={eventName} onChange={e => setEventName(e.target.value)} error={errors.eventName} />
              {!direct && <Field label="Supporting PDF" required error={errors.pdf} hint="PDF only, up to 2 MB.">
                {field => (
                  <input type="file" accept="application/pdf" onChange={e => setPdf(e.target.files[0] || null)} className="block w-full text-sm file:mr-3 file:h-9 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:font-semibold file:text-slate-800 hover:file:bg-slate-200" {...field} />
                )}
              </Field>}
              <div className="flex justify-end">
                <Button type="submit" loading={sending} disabled={starts.length === 0}>{direct ? 'Book hall' : 'Send request'}</Button>
              </div>
            </form>
          )
        }}
      </QueryView>
    </Card>
  )
}

/** The day 08:00–17:00 with accepted bookings shaded; the same bookings are listed as text. */
function DayBar({ bookings }) {
  const sorted = [...bookings].sort((a, b) => a.startTime.localeCompare(b.startTime))
  return (
    <div>
      <div className="relative h-3 overflow-hidden rounded-full bg-green-100" aria-hidden="true">
        {sorted.map(b => {
          const { left, width } = barSegment(b.startTime, b.endTime)
          return <span key={`${b.startTime}-${b.endTime}`} className="absolute inset-y-0 bg-slate-500" style={{ left: `${left}%`, width: `${width}%` }} />
        })}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500" aria-hidden="true"><span>08:00</span><span>12:30</span><span>17:00</span></div>
      <p className="mt-2 text-sm text-slate-700">
        {sorted.length === 0
          ? 'No bookings yet on this date.'
          : <>Already booked: {sorted.map(b => `${b.startTime}–${b.endTime}`).join(', ')}</>}
      </p>
    </div>
  )
}
