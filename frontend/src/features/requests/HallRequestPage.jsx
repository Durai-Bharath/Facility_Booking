import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { HALL_SLOTS } from '../../constants/periods'
import { addDays, dayOfWeek, formatDate, hasStarted, inBookingWindow, timesOverlap, todayStr, windowDays } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { pdfFileError } from '../../lib/pdfFile'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getSpecialDays } from '../booking/api'
import { getHallSlots, getHalls, submitHallRequest } from './api'

/** Weekdays from today through the role's window (Q4), plus special working Saturdays in it. */
function requestableDates(role, specialDays) {
  const today = todayStr()
  const dates = []
  for (let i = 0; i <= windowDays(role); i += 1) {
    const d = addDays(today, i)
    const day = dayOfWeek(d)
    if (day !== 0 && day !== 6) dates.push(d)
  }
  const saturdays = specialDays.map(s => s.date).filter(d => d >= today && inBookingWindow(role, d))
  return [...new Set([...dates, ...saturdays])].sort()
}

const isContinuous = slots => slots.every((s, i) => i === 0 || slots[i - 1].end === s.start)

/** Request a hall for a continuous time range; an admin approves it (Q1). */
export default function HallRequestPage() {
  const { user } = useAuth()
  const setup = useApi(async () => {
    const [halls, specialDays] = await Promise.all([getHalls(), getSpecialDays()])
    return { halls, dates: requestableDates(user.role, specialDays) }
  }, [user.role])

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Hall Booking" description="Choose a date, select continuous free slots in a hall, and send a request for approval." />
      <QueryView
        query={setup}
        loadingMessage="Loading halls..."
        errorTitle="Could not load halls"
        isEmpty={d => d.halls.length === 0}
        empty={<EmptyState title="No halls available">Ask the administrator to add hall facilities.</EmptyState>}
      >
        {({ halls, dates }) => <HallPicker halls={halls} dates={dates} />}
      </QueryView>
    </div>
  )
}

function HallPicker({ halls, dates }) {
  const [date, setDate] = useState(dates[0] || '')
  return (
    <>
      <div role="group" aria-label="Date" className="mb-6 flex gap-2 overflow-x-auto pb-2">
        {dates.map(d => (
          <button
            key={d} type="button" aria-pressed={d === date} onClick={() => setDate(d)}
            className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${d === date ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white text-primary hover:bg-beige-50'}`}
          >
            {formatDate(d)}
          </button>
        ))}
      </div>
      {halls.map(hall => <HallCard key={`${hall.name}-${date}`} hall={hall} date={date} />)}
    </>
  )
}

function HallCard({ hall, date }) {
  const toast = useToast()
  const bookings = useApi(() => getHallSlots(hall.name, date), [hall.name, date])
  const [selected, setSelected] = useState([])
  const [eventName, setEventName] = useState('')
  const [pdf, setPdf] = useState(null)
  const [fileError, setFileError] = useState('')
  const [sending, setSending] = useState(false)

  const bookingAt = slot => (bookings.data || []).find(b => timesOverlap(b.startTime, b.endTime, slot.start, slot.end))
  const continuous = isContinuous(selected)
  const ready = selected.length > 0 && continuous && eventName.trim() && pdf && !fileError

  const toggle = slot => setSelected(current => (current.some(s => s.start === slot.start)
    ? current.filter(s => s.start !== slot.start)
    : [...current, slot].sort((a, b) => a.start.localeCompare(b.start))))

  const onFile = e => {
    const file = e.target.files[0] || null
    setPdf(file)
    setFileError(file ? pdfFileError(file) : '')
  }

  const handleSubmit = async e => {
    e.preventDefault()
    if (!ready) return
    const form = new FormData()
    form.append('hallName', hall.name)
    form.append('date', date)
    form.append('startTime', selected[0].start)
    form.append('endTime', selected[selected.length - 1].end)
    form.append('eventName', eventName.trim())
    form.append('pdf', pdf)
    setSending(true)
    try {
      await submitHallRequest(form)
      toast.success(`Request sent for ${hall.name} on ${formatDate(date)}. You'll see the decision in Messages.`)
      setSelected([])
      setEventName('')
      setPdf(null)
      e.target.reset()
      bookings.reload()
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not send the request.'))
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="mb-6 rounded-xl bg-white p-5 shadow" aria-labelledby={`hall-${hall.name}`}>
      <h2 id={`hall-${hall.name}`} className="mb-3 text-lg font-bold text-primary">{hall.name}</h2>
      <QueryView query={bookings} loadingMessage="Loading slots..." errorTitle="Could not load this hall's bookings">
        {() => (
          <ul className="mb-4 flex flex-wrap gap-1.5" aria-label={`Time slots for ${hall.name}`}>
            {HALL_SLOTS.map(slot => {
              const booked = bookingAt(slot)
              const past = hasStarted(date, slot.start)
              const isSelected = selected.some(s => s.start === slot.start)
              const disabled = Boolean(booked) || past
              return (
                <li key={slot.start}>
                  <button
                    type="button" disabled={disabled} aria-pressed={isSelected} onClick={() => toggle(slot)}
                    className={`min-w-[90px] rounded border px-2 py-1.5 text-center text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
                      booked ? 'cursor-not-allowed border-red-400 bg-red-400 text-white'
                        : isSelected ? 'border-green-600 bg-green-200 text-green-900'
                          : past ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                            : 'border-slate-300 bg-white hover:bg-beige-50'}`}
                  >
                    <span className="block">{slot.start}</span>
                    <span className="block text-[10px]">{booked ? booked.userId : past ? 'Past' : isSelected ? 'Selected' : 'Free'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </QueryView>

      {selected.length > 0 && (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-3">
          <p className="w-full text-sm text-slate-700">
            {continuous
              ? <>Selected: <strong>{selected[0].start} – {selected[selected.length - 1].end}</strong></>
              : <span role="alert" className="text-red-700">The selected slots must be continuous.</span>}
          </p>
          <div className="flex min-w-[200px] flex-1 flex-col gap-1">
            <label htmlFor={`event-${hall.name}`} className="text-sm font-semibold text-slate-700">Event name <span aria-hidden="true" className="text-red-600">*</span></label>
            <input
              id={`event-${hall.name}`} required maxLength={200} value={eventName} onChange={e => setEventName(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={`pdf-${hall.name}`} className="text-sm font-semibold text-slate-700">Supporting PDF (max 2 MB) <span aria-hidden="true" className="text-red-600">*</span></label>
            <input id={`pdf-${hall.name}`} type="file" accept="application/pdf" required onChange={onFile} aria-describedby={fileError ? `pdf-error-${hall.name}` : undefined} className="text-sm" />
            {fileError && <p id={`pdf-error-${hall.name}`} className="text-xs text-red-700">{fileError}</p>}
          </div>
          <Button type="submit" variant="success" disabled={!ready} loading={sending}>Send request</Button>
        </form>
      )}
    </section>
  )
}
