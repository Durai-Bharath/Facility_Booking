import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { formatDate, hasStarted, todayStr } from '../../lib/campusTime'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getMyDay } from './api'
import { periodsWith } from './today'
import { useRelease } from './useRelease'

const REFRESH_MS = 30_000

/** Today's classes and bookings of a faculty member or student rep, period by period. */
export default function TodayPage() {
  const date = todayStr()
  const query = useApi(() => getMyDay(date), [date])
  const { reload } = query
  const release = useRelease(date, reload)

  // Keep the page current while it is open, without blanking it.
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') reload() }, REFRESH_MS)
    return () => clearInterval(id)
  }, [reload])

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader description={`${formatDate(date)} · your classes and bookings today. Free the ones you don't need.`} />
      <QueryView query={query} loadingMessage="Loading your periods..." errorTitle="Could not load today's periods">
        {({ holiday, workingDay, items }) => {
          if (holiday) return <EmptyState title={`Holiday${holiday.label ? `: ${holiday.label}` : ''}`}>No classes or bookings today.</EmptyState>
          if (!workingDay) return <EmptyState title="No classes today">It&apos;s the weekend.</EmptyState>
          return (
            <ol className="card divide-y divide-slate-100" aria-label="Today's periods">
              {periodsWith(items).map(period => <PeriodRow key={period.periodNo} period={period} started={hasStarted(date, period.start)} release={release} />)}
            </ol>
          )
        }}
      </QueryView>
    </div>
  )
}

function PeriodRow({ period, started, release }) {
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
            {!started && <> · <Link to="/classrooms" className="font-normal">book a classroom</Link></>}
          </p>
        )}
        {period.items.map(item => <Item key={item.id} item={item} release={release} />)}
        {started && <p className="text-xs text-slate-500">Started</p>}
      </div>
    </li>
  )
}

const NOTES = {
  freed: 'Freed for today. Others can book the room.',
  booked: 'The room was already booked for today by someone else.',
}

function Item({ item, release }) {
  const isClass = item.kind === 'class'
  const busy = release.busyId !== null
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium text-slate-900">{isClass ? `${item.courseCode} ${item.courseName}` : `Booking: ${item.facilityName}`}</p>
        <p className="text-slate-600">
          {(isClass ? [item.facilityName, item.bookedByName, item.classLabel] : [item.mine ? 'Booked by you' : `Booked by ${item.bookedByName}`]).join(' · ')}
        </p>
        {isClass && item.canFree && <p className="text-xs"><Link to="/projectors">Add a projector</Link></p>}
        {NOTES[item.status] && <p className="text-xs font-semibold text-amber-800">{NOTES[item.status]}</p>}
      </div>
      {item.canFree && <Button size="sm" variant="danger-ghost" loading={release.busyId === item.id} disabled={busy} onClick={() => release.free(item)} aria-label={`Free ${item.facilityName} period ${item.periodNo}`}>Free</Button>}
      {item.canRestore && <Button size="sm" variant="secondary" loading={release.busyId === item.id} disabled={busy} onClick={() => release.restore(item)} aria-label={`Restore ${item.courseCode} period ${item.periodNo}`}>Restore</Button>}
    </div>
  )
}
