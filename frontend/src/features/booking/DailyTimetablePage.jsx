import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { addDays, bookingClosed, formatDate, hasStarted, inBookingWindow, todayStr } from '../../lib/campusTime'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import PageHeader from '../../components/layout/PageHeader'
import { TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getMyDay } from './api'
import { periodsWith } from './today'
import { useRelease } from './useRelease'

const REFRESH_MS = 30_000
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value))

/**
 * A faculty member's or student rep's classes and bookings on one day, period by period. Opens on
 * today; any other date can be chosen and is kept in the address (?date=).
 */
export default function DailyTimetablePage() {
  const [params, setParams] = useSearchParams()
  const today = todayStr()
  const date = isDate(params.get('date')) ? params.get('date') : today
  const setDate = value => isDate(value) && setParams(value === today ? {} : { date: value }, { replace: true })

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader description="Your classes and bookings, period by period. Opens on today; choose another date to see its timetable." />
      <DateBar date={date} today={today} onChange={setDate} />
      <Day date={date} />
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

function Day({ date }) {
  const { user } = useAuth()
  const query = useApi(() => getMyDay(date), [date])
  const { reload } = query
  const release = useRelease(date, reload)
  const canBook = inBookingWindow(user.role, date)
  const links = user.role === ROLES.FACULTY
    ? { room: `/book/room?date=${date}`, projector: `/book/projector?date=${date}` }
    : { room: '/timetable', projector: '/timetable' } // reps book from the class timetable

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
          <div className="space-y-6">
            <MyEvents items={items.filter(i => i.kind === 'event')} release={release} />
            <ol className="card divide-y divide-slate-100" aria-label={`Periods on ${formatDate(date)}`}>
              {periodsWith(items).map(period => (
                <PeriodRow key={period.periodNo} period={period} date={date} started={hasStarted(date, period.start)} links={canBook && !bookingClosed(date, period.start) ? links : null} release={release} />
              ))}
            </ol>
          </div>
        )
      }}
    </QueryView>
  )
}

/** Events have their own times, so they are listed above the periods. */
function MyEvents({ items, release }) {
  if (items.length === 0) return null
  return (
    <Card title="Your events" bodyClassName="">
      <ul className="divide-y divide-slate-100">
        {items.map(e => (
          <li key={e.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm sm:px-6">
            <div className="min-w-0">
              <p className="font-medium text-slate-900">{e.eventName}</p>
              <p className="text-slate-600">{e.facilityName} · {e.startTime}–{e.endTime}</p>
            </div>
            {e.canFree && <Button size="sm" variant="danger-ghost" loading={release.busyId === e.id} disabled={release.busyId !== null} onClick={() => release.free(e)} aria-label={`Cancel ${e.eventName}`}>Cancel event</Button>}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function PeriodRow({ period, date, started, links, release }) {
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
            {links && <> · <Link to={links.room} className="font-normal">book a classroom</Link></>}
          </p>
        )}
        {period.items.map(item => <Item key={item.id} item={item} links={links} release={release} />)}
        {started && <p className="text-xs text-slate-500">{date === todayStr() ? 'Started' : 'Past'}</p>}
      </div>
    </li>
  )
}

const NOTES = {
  freed: 'Freed on this date. Others can book the room.',
  booked: 'The room was already booked on this date by someone else.',
}

/** The line under a class or booking. A booking for a course is an extra class. */
function detailsOf(item) {
  if (item.kind === 'class') return [item.facilityName, ...(item.equipment || []), item.bookedByName, item.classLabel]
  const by = item.mine ? 'Booked by you' : `Booked by ${item.bookedByName}`
  return item.courseCode ? ['Extra class', item.facilityName, item.facultyName, item.classLabel, by] : [by]
}

function Item({ item, links, release }) {
  const isClass = item.kind === 'class'
  const busy = release.busyId !== null
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium text-slate-900">{item.courseCode ? `${item.courseCode} ${item.courseName}` : `Booking: ${item.facilityName}`}</p>
        <p className="text-slate-600">
          {detailsOf(item).filter(Boolean).join(' · ')}
        </p>
        {isClass && item.canFree && links && <p className="text-xs"><Link to={links.projector}>Add a projector</Link></p>}
        {NOTES[item.status] && <p className="text-xs font-semibold text-amber-800">{NOTES[item.status]}</p>}
      </div>
      {item.canFree && <Button size="sm" variant="danger-ghost" loading={release.busyId === item.id} disabled={busy} onClick={() => release.free(item)} aria-label={`Free ${item.facilityName} period ${item.periodNo}`}>Free</Button>}
      {item.canRestore && <Button size="sm" variant="secondary" loading={release.busyId === item.id} disabled={busy} onClick={() => release.restore(item)} aria-label={`Restore ${item.courseCode} period ${item.periodNo}`}>Restore</Button>}
    </div>
  )
}
