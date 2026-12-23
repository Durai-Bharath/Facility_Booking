import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { useFacilityTypes } from '../../app/facilityTypes'
import { navItemsFor } from '../../app/routes'
import { ROLES, roleLabel } from '../../constants/roles'
import { formatDate, hasStarted, todayStr } from '../../lib/campusTime'
import { requestDate, requestTime, requestTitle } from '../../lib/requests'
import { useApi } from '../../hooks/useApi'
import Card from '../../components/ui/Card'
import StatusBadge from '../../components/ui/StatusBadge'
import { QueryView } from '../../components/ui/States'
import { getMyDay } from '../booking/api'
import { takesPlace } from '../booking/today'
import { getMyRequests } from '../requests/api'
import { getRequests } from '../admin/api'

const { ADMIN, CSEA, FACULTY, STUDENT_REP } = ROLES

/**
 * Home (docs/DECISIONS.md Q11): a short summary from real data for the role, then a shortcut to
 * every page the role can open. Each summary loads on its own, so one failing does not hide the rest.
 */
export default function HomePage() {
  const { user } = useAuth()
  const { types } = useFacilityTypes()
  const shortcuts = navItemsFor(user.role, types)
    .flatMap(item => (item.path ? [item] : item.items)) // a group without a page of its own: its pages
    .filter(item => item.path !== '/home')

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome, {user.name || user.userId}</h1>
        <p className="mt-1 text-sm text-slate-600">{roleLabel(user.role)} · {formatDate(todayStr())}</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[FACULTY, STUDENT_REP].includes(user.role) && <TodaySummary />}
        {user.role !== ADMIN && <MyRequestsSummary role={user.role} />}
        {user.role === ADMIN && <PendingRequestsSummary />}
      </div>

      <h2 className="mb-3 mt-10 section-title">Go to</h2>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shortcuts.map(item => (
          <li key={item.path}>
            <Link to={item.path} className="card block h-full p-4 no-underline transition-colors hover:border-brand-300 hover:bg-brand-50/40 hover:no-underline">
              <span className="font-semibold text-slate-900">{item.label} <span aria-hidden="true" className="text-brand-700">→</span></span>
              {item.summary && <span className="mt-1 block text-sm text-slate-600">{item.summary}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

function TodaySummary() {
  const date = todayStr()
  const query = useApi(() => getMyDay(date), [date])
  return (
    <Card title="Your periods today" actions={<Link to="/booking" className="text-sm font-semibold" aria-label="Open Daily Timetable">Open</Link>}>
      <QueryView query={query} loadingMessage="Loading today..." errorTitle="Could not load today">
        {({ holiday, workingDay, items }) => {
          if (holiday) return <Plain>Holiday{holiday.label ? `: ${holiday.label}` : ''}. No classes today.</Plain>
          if (!workingDay) return <Plain>No classes today. It&apos;s the weekend.</Plain>
          const today = items.filter(takesPlace).sort((a, b) => a.startTime.localeCompare(b.startTime))
          if (today.length === 0) return <Plain>Nothing booked or scheduled for you today.</Plain>
          const upcoming = today.filter(i => !hasStarted(date, i.startTime))
          return (
            <>
              <p className="mb-3 text-sm text-slate-600">{today.length} today · {upcoming.length} still to come</p>
              <ul className="divide-y divide-slate-100 text-sm">
                {today.map(i => (
                  <li key={i.id} className={`flex gap-4 py-2 ${hasStarted(date, i.startTime) ? 'text-slate-500' : ''}`}>
                    <span className="w-24 shrink-0 tabular-nums">{i.startTime} – {i.endTime}</span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium">{i.courseCode || i.eventName || 'Booking'}</span>
                      <span className="text-slate-600"> · {i.facilityName}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )
        }}
      </QueryView>
    </Card>
  )
}

async function loadMyRequests() {
  const all = await getMyRequests()
  const today = todayStr()
  const when = r => `${r.date || ''} ${r.startTime}` // weekly ones have no date and come first
  const byDate = (a, b) => when(a).localeCompare(when(b))
  return {
    pending: all.filter(r => r.status === 'pending').sort(byDate),
    upcoming: all.filter(r => r.status === 'accepted' && r.purpose === 'event' && r.date >= today).sort(byDate),
  }
}

/** Where each role books or requests, for when there is nothing to show. */
const START = {
  [FACULTY]: <Link to="/events">Book for an event</Link>,
  [CSEA]: <Link to="/events">Request a facility</Link>,
  [STUDENT_REP]: <Link to="/timetable">Open the class timetable</Link>,
}

function MyRequestsSummary({ role }) {
  const direct = role === FACULTY
  const query = useApi(loadMyRequests, [])
  return (
    <Card title={direct ? 'Your event bookings' : 'Your requests'} actions={<Link to="/messages" className="text-sm font-semibold" aria-label="Open your bookings and requests">Open</Link>}>
      <QueryView query={query} loadingMessage="Loading your requests..." errorTitle="Could not load your requests">
        {({ pending, upcoming }) => {
          if (pending.length === 0 && upcoming.length === 0) {
            return <Plain>{direct ? 'No upcoming events.' : 'No pending requests.'} {START[role]}.</Plain>
          }
          const shown = [...pending, ...upcoming].slice(0, 4)
          return (
            <>
              <p className="mb-3 text-sm text-slate-600">{[!direct && `${pending.length} waiting for a decision`, role !== STUDENT_REP && `${upcoming.length} confirmed and upcoming`].filter(Boolean).join(' · ')}</p>
              <ul className="divide-y divide-slate-100 text-sm">
                {shown.map(r => (
                  <li key={r._id} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{requestTitle(r)}</span>
                      <span className="block truncate text-slate-600">{r.facilityName} · {requestDate(r)}, {requestTime(r)}</span>
                    </span>
                    <StatusBadge status={r.status} />
                  </li>
                ))}
              </ul>
            </>
          )
        }}
      </QueryView>
    </Card>
  )
}

const loadPendingCount = () => getRequests({ status: 'pending' }).then(list => list.length)

function PendingRequestsSummary() {
  const query = useApi(loadPendingCount, [])
  return (
    <Card title="Waiting for your decision" actions={<Link to="/requests" className="text-sm font-semibold" aria-label="Review requests">Review</Link>}>
      <QueryView query={query} loadingMessage="Loading requests..." errorTitle="Could not load requests">
        {count => (
          <dl className="rounded-lg bg-slate-50 p-4">
            <dt className="text-sm text-slate-600">Pending requests</dt>
            <dd className="mt-1 text-3xl font-bold tabular-nums text-slate-900">{count}</dd>
          </dl>
        )}
      </QueryView>
    </Card>
  )
}

const Plain = ({ children }) => <p className="text-sm text-slate-600">{children}</p>
