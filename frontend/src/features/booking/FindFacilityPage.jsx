import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { typeName, useFacilityTypes } from '../../app/facilityTypes'
import { EVENT_SLOTS, PERIOD_TIMES } from '../../constants/periods'
import { ROLES } from '../../constants/roles'
import { bookingClosed, formatDate, inBookingWindow, todayStr } from '../../lib/campusTime'
import { holidayOn } from '../../lib/holidays'
import { useApi } from '../../hooks/useApi'
import Card from '../../components/ui/Card'
import FilterChips from '../../components/ui/FilterChips'
import Notice from '../../components/ui/Notice'
import PendingBadge from '../../components/ui/PendingBadge'
import PageHeader from '../../components/layout/PageHeader'
import { SelectField, TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import EventDialog from '../requests/EventDialog'
import { requestableDates } from '../requests/eventSlots'
import { FacilityCards } from '../requests/components'
import { getCourses, getPrograms } from '../timetable/api'
import BookPeriodDialog from './BookPeriodDialog'
import { getAllFacilities, getBookableDates, getHolidays, getUsage } from './api'
import { findFree } from './freeFacilities'
import { defaultBookingDate } from './today'

const PURPOSES = [{ value: 'class', label: 'For a class' }, { value: 'event', label: 'For an event' }]

/**
 * Which facilities of every type are free at one time, with enough seats, and book or request one in a window on
 * this page. Faculty and admins search by period for a class or by time for an event; CSEA only for events.
 * Student reps see the same in the list of facilities of their class timetable.
 */
export default function FindFacilityPage() {
  const { user } = useAuth()
  const { role } = user
  const forClasses = role !== ROLES.CSEA
  const setup = useApi(async () => {
    const [dates, holidays, facilities, courses, programs] = await Promise.all([
      getBookableDates(), getHolidays(), getAllFacilities(), forClasses ? getCourses() : [], forClasses ? getPrograms() : [],
    ])
    return { classDates: dates.filter(d => inBookingWindow(role, d)), eventDates: requestableDates(role), holidays, facilities, courses, programs }
  }, [role, forClasses])

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader description={`Say when, and how many seats you need. Everything that is free then is listed, and you can ${forClasses ? 'book' : 'request'} it right here.`} />
      <QueryView
        query={setup} loadingMessage="Loading facilities..." errorTitle="Could not load the facilities"
        isEmpty={d => d.eventDates.length === 0 || d.facilities.length === 0}
        empty={<EmptyState title="Nothing can be booked">There is no open date or no facility yet.</EmptyState>}
      >
        {lists => <Finder {...lists} forClasses={forClasses} />}
      </QueryView>
    </div>
  )
}

const firstOpenPeriod = date => PERIOD_TIMES.find(p => !bookingClosed(date, p.start))?.periodNo ?? PERIOD_TIMES.length

function Finder({ classDates, eventDates, holidays, facilities, courses, programs, forClasses }) {
  const { types } = useFacilityTypes()
  const [purpose, setPurpose] = useState(forClasses ? 'class' : 'event')
  const [date, setDate] = useState(() => defaultBookingDate(classDates.length ? classDates : eventDates))
  const [periodNo, setPeriodNo] = useState(() => firstOpenPeriod(date))
  const [times, setTimes] = useState({ startTime: '', endTime: '' })
  const [seats, setSeats] = useState('')
  const [type, setType] = useState('')
  const [sent, setSent] = useState(null)

  const isClass = purpose === 'class'
  const dates = isClass ? classDates : eventDates
  const holiday = holidayOn(holidays, date)
  const period = PERIOD_TIMES[periodNo - 1]
  const range = isClass ? { startTime: period.start, endTime: period.end } : times
  const problem = whatIsMissing({ date, dates, eventDates, holiday, range })

  const chooseStart = startTime => setTimes(t => ({ startTime, endTime: t.endTime > startTime ? t.endTime : '' }))

  return (
    <div className="space-y-6">
      <Card title="When and how big?">
        {forClasses && <div className="mb-4"><FilterChips label="Purpose" options={PURPOSES} value={purpose} onChange={v => { setPurpose(v); setSent(null) }} /></div>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <TextField label="Date" required type="date" min={todayStr()} max={dates[dates.length - 1]} value={date} onChange={e => setDate(e.target.value)} />
          {isClass
            ? (
              <SelectField
                label="Period" required className="lg:col-span-2" value={periodNo} onChange={e => setPeriodNo(Number(e.target.value))}
                options={PERIOD_TIMES.map(p => ({ value: p.periodNo, label: `P${p.periodNo} (${p.start}–${p.end})` }))}
              />
            )
            : (
              <>
                <SelectField label="Start time" required placeholder="Choose" value={times.startTime} onChange={e => chooseStart(e.target.value)} options={EVENT_SLOTS.map(s => ({ value: s.start, label: s.start }))} />
                <SelectField
                  label="End time" required placeholder="Choose" value={times.endTime} onChange={e => setTimes(t => ({ ...t, endTime: e.target.value }))}
                  options={EVENT_SLOTS.filter(s => s.end > times.startTime).map(s => ({ value: s.end, label: s.end }))}
                />
              </>
            )}
          <TextField label="Seats needed" type="number" inputMode="numeric" min={1} placeholder="Any" value={seats} onChange={e => setSeats(e.target.value)} />
          <SelectField label="Type" placeholder="All types" value={type} onChange={e => setType(e.target.value)} options={types.map(t => ({ value: t.key, label: t.name }))} />
        </div>
      </Card>
      {sent && <Notice kind="success" role="status" title={`${sent.confirmed ? 'Booked:' : 'Request sent for'} ${sent.facilityName} on ${formatDate(sent.date)}, ${sent.startTime}–${sent.endTime}.`} />}
      {problem
        ? <EmptyState title={problem} />
        : <Results {...{ facilities, types, date, range, isClass, periodNo, type, courses, programs }} seats={Math.max(0, Number(seats) || 0)} onSent={setSent} />}
    </div>
  )
}

function whatIsMissing({ date, dates, eventDates, holiday, range: { startTime, endTime } }) {
  if (!date) return 'Choose a date'
  if (!eventDates.includes(date)) return `Nothing can be booked on ${formatDate(date)}`
  if (!dates.includes(date)) {
    const reason = holiday ? `a holiday${holiday.label ? ` (${holiday.label})` : ''}` : 'not a working day'
    return `${formatDate(date)} is ${reason}: only events can be booked`
  }
  if (!startTime || !endTime) return 'Choose a start and end time'
  if (bookingClosed(date, startTime)) return 'It is too late to book this time'
  return ''
}

function Results({ facilities, types, date, range, isClass, periodNo, seats, type, courses, programs, onSent }) {
  const { user } = useAuth()
  const usage = useApi(() => getUsage(date), [date])
  const [chosen, setChosen] = useState(null)
  const close = () => setChosen(null)

  return (
    <QueryView query={usage} loadingMessage="Looking for free facilities..." errorTitle="Could not load what is booked on this date">
      {byName => {
        const free = findFree({ facilities, types, usage: byName, date, range, seats, type })
        return (
          <section aria-labelledby="free-facilities" className="space-y-4">
            <div>
              <h2 id="free-facilities" className="section-title" aria-live="polite">{free.length} free</h2>
              <p className="text-sm text-slate-600">{formatDate(date)}, {range.startTime}–{range.endTime}{seats > 0 && `, ${seats} seats or more, closest fit first`}</p>
            </div>
            {free.length === 0
              ? <EmptyState title="Nothing is free">Try another time{seats > 0 && ', fewer seats'}{type && ' or all types'}.</EmptyState>
              : (
                <FacilityCards
                  facilities={free} actionLabel={user.role === ROLES.CSEA ? 'Request' : 'Book'} onChoose={f => { onSent(null); setChosen(f) }}
                  noteFor={f => <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">{typeName(types, f.type)}<PendingBadge count={f.pending} /></span>}
                />
              )}
            {chosen && isClass && (
              <BookPeriodDialog facility={chosen} date={date} periodNo={periodNo} pending={chosen.pending} courses={courses} programs={programs} onClose={close} onChanged={usage.reload} />
            )}
            {chosen && !isClass && (
              <EventDialog facility={chosen} date={date} times={range} {...byName[chosen.name]} onClose={close} onSent={result => { close(); onSent(result) }} onChanged={usage.reload} />
            )}
          </section>
        )
      }}
    </QueryView>
  )
}
