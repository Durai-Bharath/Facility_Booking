import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { OWN_TIMETABLE } from '../../app/routes'
import { ROLES } from '../../constants/roles'
import { addDays, formatDate, hasStarted, inBookingWindow, todayStr } from '../../lib/campusTime'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import PageHeader from '../../components/layout/PageHeader'
import { TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import ClassPicker from '../timetable/ClassPicker'
import { getPrograms } from '../timetable/api'
import { EMPTY_CLASS, classKeyOf, isCompleteClass } from '../timetable/classes'
import { getMyDay } from './api'
import { periodsWith } from './today'
import { useRelease } from './useRelease'

const REFRESH_MS = 30_000
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value))

/**
 * The timetable of one day, opening on today; any other date can be chosen and is kept in the address
 * (?date=). Faculty and student reps see their own classes and bookings. The admin and CSEA have no
 * classes of their own, so they choose one; until then CSEA see their own bookings.
 */
export default function TodayPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const today = todayStr()
  const date = isDate(params.get('date')) ? params.get('date') : today
  const setDate = value => isDate(value) && setParams(value === today ? {} : { date: value }, { replace: true })
  const choosesClass = !OWN_TIMETABLE.includes(user.role)

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={date === today ? undefined : `Periods on ${formatDate(date)}`}
        description={choosesClass
          ? 'Choose a class to see its timetable for today, or for any other date.'
          : 'Your classes and bookings for today. Choose another date to see its timetable.'}
      />
      <DateBar date={date} today={today} onChange={setDate} />
      {choosesClass
        ? <ChosenClassDay date={date} hasOwnBookings={user.role === ROLES.CSEA} />
        : <Day date={date} />}
    </div>
  )
}

function DateBar({ date, today, onChange }) {
  return (
    <Card bodyClassName="p-4">
      <div className="flex flex-wrap items-end gap-3">
        <TextField label="Date" type="date" value={date} onChange={e => onChange(e.target.value)} className="w-44" />
        <Button variant="secondary" onClick={() => onChange(addDays(date, -1))}>Previous day</Button>
        <Button variant="secondary" onClick={() => onChange(addDays(date, 1))}>Next day</Button>
        {date !== today && <Button variant="ghost" onClick={() => onChange(today)}>Back to today</Button>}
      </div>
      <p className="mt-3 text-sm font-medium text-slate-900" aria-live="polite">{formatDate(date)}{date === today && ' (today)'}</p>
    </Card>
  )
}

function ChosenClassDay({ date, hasOwnBookings }) {
  const programs = useApi(getPrograms, [])
  const [chosen, setChosen] = useState(EMPTY_CLASS)
  return (
    <QueryView query={programs} loadingMessage="Loading classes..." errorTitle="Could not load the classes">
      {list => (
        <>
          <Card bodyClassName="p-4"><ClassPicker programs={list} value={chosen} onChange={setChosen} /></Card>
          {isCompleteClass(chosen, list) && <Day date={date} classKey={classKeyOf(chosen)} />}
          {!isCompleteClass(chosen, list) && (hasOwnBookings
            ? (
              <section aria-labelledby="own-bookings" className="space-y-3">
                <h2 id="own-bookings" className="section-title">Your bookings</h2>
                <Day date={date} />
              </section>
            )
            : <EmptyState title="Choose a class">Its periods for this date appear here.</EmptyState>)}
        </>
      )}
    </QueryView>
  )
}

function Day({ date, classKey }) {
  const { user } = useAuth()
  const query = useApi(() => getMyDay(date, classKey), [date, classKey])
  const { reload } = query
  const release = useRelease(date, reload)
  const canBook = user.role !== ROLES.ADMIN && inBookingWindow(user.role, date)

  // Keep the page current while it is open, without blanking it.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') reload() }, REFRESH_MS)
    return () => clearInterval(id)
  }, [reload])

  return (
    <QueryView query={query} loadingMessage="Loading the periods..." errorTitle="Could not load the periods">
      {({ holiday, workingDay, items }) => {
        if (holiday) return <EmptyState title={`Holiday${holiday.label ? `: ${holiday.label}` : ''}`}>No classes on this date.</EmptyState>
        if (!workingDay) return <EmptyState title="No classes on this date">It&apos;s a weekend.</EmptyState>
        return (
          <ol className="card divide-y divide-slate-100" aria-label={`Periods on ${formatDate(date)}`}>
            {periodsWith(items).map(period => (
              <PeriodRow key={period.periodNo} period={period} date={date} started={hasStarted(date, period.start)} canBook={canBook} release={release} />
            ))}
          </ol>
        )
      }}
    </QueryView>
  )
}

function PeriodRow({ period, date, started, canBook, release }) {
  return (
    <li className={`flex flex-col gap-2 px-4 py-4 sm:flex-row sm:gap-6 sm:px-6 ${started ? 'bg-slate-50/70' : ''}`}>
      <div className="w-28 shrink-0">
        <h2 className="text-sm font-semibold text-slate-900">Period {period.periodNo}</h2>
        <p className="text-xs tabular-nums text-slate-600">{period.start} – {period.end}</p>
      </div>
      <div className="min-w-0 flex-1 space-y-3 text-sm">
        {period.items.length === 0 && (
          <p className="font-medium text-green-800">
            Free period
            {!started && canBook && <> · <Link to={`/classrooms?date=${date}`} className="font-normal">book a classroom</Link></>}
          </p>
        )}
        {period.items.map(item => <Item key={item.id} item={item} date={date} canBook={canBook} release={release} />)}
        {started && <p className="text-xs text-slate-500">{date === todayStr() ? 'Started' : 'Past'}</p>}
      </div>
    </li>
  )
}

const NOTES = {
  freed: 'Freed on this date. Others can book the room.',
  booked: 'The room was already booked on this date by someone else.',
}

function Item({ item, date, canBook, release }) {
  const isClass = item.kind === 'class'
  const busy = release.busyId !== null
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium text-slate-900">{isClass ? `${item.courseCode} ${item.courseName}` : `Booking: ${item.facilityName}`}</p>
        <p className="text-slate-600">
          {(isClass ? [item.facilityName, item.bookedByName, item.classLabel] : [item.mine ? 'Booked by you' : `Booked by ${item.bookedByName}`]).join(' · ')}
        </p>
        {isClass && item.canFree && canBook && <p className="text-xs"><Link to={`/projectors?date=${date}`}>Add a projector</Link></p>}
        {NOTES[item.status] && <p className="text-xs font-semibold text-amber-800">{NOTES[item.status]}</p>}
      </div>
      {item.canFree && <Button size="sm" variant="danger-ghost" loading={release.busyId === item.id} disabled={busy} onClick={() => release.free(item)} aria-label={`Free ${item.facilityName} period ${item.periodNo}`}>Free</Button>}
      {item.canRestore && <Button size="sm" variant="secondary" loading={release.busyId === item.id} disabled={busy} onClick={() => release.restore(item)} aria-label={`Restore ${item.courseCode} period ${item.periodNo}`}>Restore</Button>}
    </div>
  )
}
