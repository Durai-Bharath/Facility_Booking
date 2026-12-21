import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { navItemsFor } from '../../app/routes'
import { ROLES, roleLabel } from '../../constants/roles'
import { formatDate, hasStarted, todayStr } from '../../lib/campusTime'
import { useApi } from '../../hooks/useApi'
import Card from '../../components/ui/Card'
import StatusBadge from '../../components/ui/StatusBadge'
import { QueryView } from '../../components/ui/States'
import { loadToday, placeOf } from '../booking/today'
import { getMyAuditoriumRequests, getMyHallRequests } from '../requests/api'
import { getRequests } from '../admin/api'

const { ADMIN, SECRETARY, FACULTY, STUDENT_REP, STUDENT } = ROLES
const SEES_TODAY = [FACULTY, STUDENT_REP, STUDENT]
const MAKES_REQUESTS = [FACULTY, SECRETARY, STUDENT_REP]
const REQUESTS_AUDITORIUM = [FACULTY, SECRETARY]

/**
 * Home (docs/DECISIONS.md Q11): a short summary from real data for the role, then a shortcut to
 * every page the role can open. Each summary loads on its own, so one failing does not hide the rest.
 */
export default function HomePage() {
  const { user } = useAuth()
  const shortcuts = navItemsFor(user.role).filter(item => item.path !== '/home')

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Welcome, {user.userId}</h1>
        <p className="mt-1 text-sm text-slate-600">{roleLabel(user.role)} · {formatDate(todayStr())}</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {SEES_TODAY.includes(user.role) && <TodaySummary role={user.role} />}
        {MAKES_REQUESTS.includes(user.role) && <MyRequestsSummary role={user.role} />}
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

function TodaySummary({ role }) {
  const date = todayStr()
  const query = useApi(loadToday, [date])
  const title = role === STUDENT ? 'Your classes today' : 'Your periods today'
  return (
    <Card title={title} actions={<Link to="/booking" className="text-sm font-semibold" aria-label={`Open ${role === STUDENT ? 'My Timetable' : "Today's Periods"}`}>Open</Link>}>
      <QueryView query={query} loadingMessage="Loading today..." errorTitle="Could not load today">
        {({ periods, holiday, specialDay, isWeekend }) => {
          if (holiday) return <Plain>Holiday{holiday.label ? `: ${holiday.label}` : ''}. No classes today.</Plain>
          if (specialDay) return <Plain>Special working Saturday. Check Facility Booking for today's rooms.</Plain>
          if (isWeekend) return <Plain>No classes today. It's the weekend.</Plain>
          const classes = periods.filter(p => !p.free)
          if (classes.length === 0) return <Plain>Nothing booked or scheduled for you today.</Plain>
          const upcoming = classes.filter(p => !hasStarted(date, p.startTime))
          return (
            <>
              <p className="mb-3 text-sm text-slate-600">
                {classes.length} {classes.length === 1 ? 'period' : 'periods'} today · {upcoming.length} still to come
              </p>
              <ul className="divide-y divide-slate-100 text-sm">
                {classes.map(p => (
                  <li key={p.periodNo} className={`flex gap-4 py-2 ${hasStarted(date, p.startTime) ? 'text-slate-500' : ''}`}>
                    <span className="w-24 shrink-0 tabular-nums">{p.startTime} – {p.endTime}</span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium">{p.courseCode || 'Booking'}</span>
                      {placeOf(p) && <span className="text-slate-600"> · {placeOf(p)}</span>}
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

async function loadMyRequests(role) {
  const [halls, auditoriums] = await Promise.all([
    getMyHallRequests(),
    REQUESTS_AUDITORIUM.includes(role) ? getMyAuditoriumRequests() : Promise.resolve([]),
  ])
  const today = todayStr()
  const all = [
    ...halls.map(r => ({ ...r, kind: 'Hall', place: r.hallName })),
    ...auditoriums.map(r => ({ ...r, kind: 'Auditorium', place: r.venue })),
  ]
  const byDate = (a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`)
  return {
    pending: all.filter(r => r.status === 'pending').sort(byDate),
    upcoming: all.filter(r => r.status === 'accepted' && r.date >= today).sort(byDate),
  }
}

function MyRequestsSummary({ role }) {
  const query = useApi(() => loadMyRequests(role), [role])
  return (
    <Card title="Your requests" actions={<Link to="/messages" className="text-sm font-semibold" aria-label="Open My Requests">Open</Link>}>
      <QueryView query={query} loadingMessage="Loading your requests..." errorTitle="Could not load your requests">
        {({ pending, upcoming }) => {
          if (pending.length === 0 && upcoming.length === 0) {
            return <Plain>No pending requests and no upcoming events. Request a <Link to="/halls">hall</Link>{REQUESTS_AUDITORIUM.includes(role) && <> or an <Link to="/auditorium">auditorium</Link></>}.</Plain>
          }
          const shown = [...pending, ...upcoming].slice(0, 4)
          return (
            <>
              <p className="mb-3 text-sm text-slate-600">{pending.length} waiting for a decision · {upcoming.length} accepted and upcoming</p>
              <ul className="divide-y divide-slate-100 text-sm">
                {shown.map(r => (
                  <li key={r._id} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.eventName}</span>
                      <span className="block truncate text-slate-600">{r.kind}: {r.place} · {formatDate(r.date)}, {r.startTime}–{r.endTime}</span>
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

async function loadPendingCounts() {
  const [halls, auditoriums] = await Promise.all([
    getRequests('hall', { status: 'pending' }),
    getRequests('auditorium', { status: 'pending' }),
  ])
  return { halls: halls.length, auditoriums: auditoriums.length }
}

function PendingRequestsSummary() {
  const query = useApi(loadPendingCounts, [])
  return (
    <Card title="Waiting for your decision" actions={<Link to="/requests" className="text-sm font-semibold" aria-label="Review requests">Review</Link>}>
      <QueryView query={query} loadingMessage="Loading requests..." errorTitle="Could not load requests">
        {({ halls, auditoriums }) => (
          <dl className="grid grid-cols-2 gap-4">
            <Count label="Hall requests" value={halls} />
            <Count label="Auditorium requests" value={auditoriums} />
          </dl>
        )}
      </QueryView>
    </Card>
  )
}

function Count({ label, value }) {
  return (
    <div className="rounded-lg bg-slate-50 p-4">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="mt-1 text-3xl font-bold tabular-nums text-slate-900">{value}</dd>
    </div>
  )
}

const Plain = ({ children }) => <p className="text-sm text-slate-600">{children}</p>
