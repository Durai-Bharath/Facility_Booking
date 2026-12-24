import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { KINDS, useFacilityTypes } from '../../app/facilityTypes'
import { ROLES } from '../../constants/roles'
import { addDays, bookingClosed, formatDate, hasStarted, inBookingWindow, todayStr } from '../../lib/campusTime'
import { holidayName } from '../../lib/holidays'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import PageHeader from '../../components/layout/PageHeader'
import { TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import AddEquipmentDialog from './AddEquipmentDialog'
import { getMyDay } from './api'
import { periodsWith } from './today'
import { useRelease } from './useRelease'

const REFRESH_MS = 30_000
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value))

/**
 * Everything a faculty member or student rep has on one day, period by period: to look up, to free what won't
 * take place, and to add a projector to a class. Reserving rooms happens on other pages. Opens on today; any
 * other date can be chosen and is kept in the address (?date=).
 */
export default function MySchedulePage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const today = todayStr()
  const date = isDate(params.get('date')) ? params.get('date') : today
  const setDate = value => isDate(value) && setParams(value === today ? {} : { date: value }, { replace: true })

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        description={user.role === ROLES.FACULTY
          ? <>What you have on one day: the classes you teach, your bookings and events. Free what won&apos;t take place. To book a room, use <Link to="/book">Academic Booking</Link>.</>
          : <>What your class has on one day, with extra classes and freed dates. To reserve or change anything, use <Link to="/timetable">Class Timetable</Link>.</>}
      />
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
  const { types } = useFacilityTypes()
  const [addingTo, setAddingTo] = useState(null) // the class that gets equipment
  const equipmentTypes = types.filter(t => t.kind === KINDS.EQUIPMENT)
  const canAdd = equipmentTypes.length > 0 && inBookingWindow(user.role, date)
  const addLabel = equipmentTypes.length === 1 ? `Add a ${equipmentTypes[0].name.toLowerCase()}` : 'Add equipment'

  // Keep the page current while it is open, without blanking it.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') reload() }, REFRESH_MS)
    return () => clearInterval(id)
  }, [reload])

  return (
    <QueryView query={query} loadingMessage="Loading the periods..." errorTitle="Could not load the periods">
      {({ holiday, workingDay, items }) => {
        const events = <MyEvents items={items.filter(i => i.kind === 'event')} release={release} />
        if (holiday || !workingDay) {
          return (
            <div className="space-y-6">
              {events}
              {holiday
                ? <EmptyState title={holidayName(holiday)}>No classes on this date.</EmptyState>
                : <EmptyState title="No classes on this date">It&apos;s a weekend.</EmptyState>}
            </div>
          )
        }
        return (
          <div className="space-y-6">
            {events}
            <ol className="card divide-y divide-slate-100" aria-label={`Periods on ${formatDate(date)}`}>
              {periodsWith(items).map(period => (
                <PeriodRow key={period.periodNo} period={period} date={date} started={hasStarted(date, period.start)} addLabel={canAdd && !bookingClosed(date, period.start) ? addLabel : ''} onAdd={setAddingTo} release={release} />
              ))}
            </ol>
            {addingTo && <AddEquipmentDialog cls={addingTo} date={date} title={addLabel} onClose={() => setAddingTo(null)} onChanged={reload} />}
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

function PeriodRow({ period, date, started, addLabel, onAdd, release }) {
  return (
    <li className={`flex flex-col gap-2 px-4 py-4 sm:flex-row sm:gap-6 sm:px-6 ${started ? 'bg-slate-50/70' : ''}`}>
      <div className="w-28 shrink-0">
        <h2 className="text-sm font-semibold text-slate-900">Period {period.periodNo}</h2>
        <p className="text-xs tabular-nums text-slate-600">{period.start} – {period.end}</p>
      </div>
      <div className="min-w-0 flex-1 space-y-3 text-sm">
        {period.items.length === 0 && <p className="text-slate-500">Nothing scheduled</p>}
        {period.items.map(item => <Item key={item.id} item={item} addLabel={addLabel} onAdd={onAdd} release={release} />)}
        {started && <p className="text-xs text-slate-500">{date === todayStr() ? 'Started' : 'Past'}</p>}
      </div>
    </li>
  )
}

const NOTES = {
  freed: 'Freed on this date. Others can book the room.',
  booked: 'The room was already booked on this date by someone else.',
}

/** What a class or booking is called, and the line under it. A room booked for a course is an extra class. */
function describe(item, type) {
  const by = item.mine ? 'Booked by you' : `Booked by ${item.bookedByName}`
  if (item.kind === 'booking' && type?.kind === KINDS.EQUIPMENT) return { title: `${type.name} ${item.facilityName}`, details: [item.courseCode && `For ${item.courseCode}`, item.classLabel, by] }
  if (item.kind === 'class') return { title: `${item.courseCode} ${item.courseName}`, details: [item.facilityName, ...(item.equipment || []), item.bookedByName, item.classLabel] }
  if (item.courseCode) return { title: `${item.courseCode} ${item.courseName}`, details: ['Extra class', item.facilityName, item.facultyName, item.classLabel, by] }
  return { title: `Booking: ${item.facilityName}`, details: [item.classLabel, by] }
}

function Item({ item, addLabel, onAdd, release }) {
  const { types } = useFacilityTypes()
  const { title, details } = describe(item, types.find(t => t.key === item.type))
  const busy = release.busyId !== null
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium text-slate-900">{title}</p>
        <p className="text-slate-600">{details.filter(Boolean).join(' · ')}</p>
        {item.kind === 'class' && item.canFree && addLabel && (
          <Button size="sm" variant="ghost" className="-ml-3" onClick={() => onAdd(item)} aria-label={`${addLabel} to ${item.courseCode} period ${item.periodNo}`}>{addLabel}</Button>
        )}
        {item.status !== 'freed' && item.closed?.map(c => <p key={c.name} className="text-xs font-semibold text-amber-800">{c.name} is closed for maintenance: {c.reason}</p>)}
        {NOTES[item.status] && <p className="text-xs font-semibold text-amber-800">{NOTES[item.status]}</p>}
      </div>
      {item.canFree && <Button size="sm" variant="danger-ghost" loading={release.busyId === item.id} disabled={busy} onClick={() => release.free(item)} aria-label={`Free ${item.facilityName} period ${item.periodNo}`}>Free</Button>}
      {item.canRestore && <Button size="sm" variant="secondary" loading={release.busyId === item.id} disabled={busy} onClick={() => release.restore(item)} aria-label={`Restore ${item.courseCode} period ${item.periodNo}`}>Restore</Button>}
    </div>
  )
}
