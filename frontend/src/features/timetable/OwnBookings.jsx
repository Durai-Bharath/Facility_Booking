import { Link } from 'react-router-dom'
import { formatDate } from '../../lib/campusTime'
import { requestDate, requestFacility, requestTime, requestTitle } from '../../lib/requests'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import { QueryView } from '../../components/ui/States'
import { getMyBookings } from '../booking/api'
import { useRelease } from '../booking/useRelease'
import { getMyRequests } from '../requests/api'

/** Below a rep's timetable: the class's coming extra classes, and hall requests waiting for the admin. */
export default function OwnBookings() {
  const query = useApi(async () => {
    const [bookings, requests] = await Promise.all([getMyBookings(), getMyRequests()])
    return { bookings, pending: requests.filter(r => r.status === 'pending') }
  }, [])
  const release = useRelease(null, query.reload)

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      <Card title="Extra classes on one date">
        <QueryView query={query} loadingMessage="Loading extra classes..." errorTitle="Could not load the extra classes" isEmpty={d => d.bookings.length === 0} empty={<p className="text-sm text-slate-600">None coming up. Choose + Add in a period, then One date only.</p>}>
          {({ bookings }) => (
            <ul className="divide-y divide-slate-100 text-sm">
              {bookings.map(b => (
                <li key={b.id} className="flex items-start justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{formatDate(b.date)}, period {b.periodNo}</p>
                    <p className="text-slate-600">{[b.facilityName, b.courseCode, b.facultyName, !b.mine && `booked by ${b.bookedByName}`].filter(Boolean).join(' · ')}</p>
                  </div>
                  {b.canFree && <Button size="sm" variant="danger-ghost" loading={release.busyId === b.id} disabled={release.busyId !== null} onClick={() => release.free(b)} aria-label={`Free ${b.facilityName} on ${formatDate(b.date)}, period ${b.periodNo}`}>Free</Button>}
                </li>
              ))}
            </ul>
          )}
        </QueryView>
      </Card>
      <Card title="Waiting for approval" actions={<Link to="/messages" className="text-sm font-semibold">My Requests</Link>}>
        <QueryView query={query} loadingMessage="Loading requests..." errorTitle="Could not load the requests" isEmpty={d => d.pending.length === 0} empty={<p className="text-sm text-slate-600">No hall requests are waiting.</p>}>
          {({ pending }) => (
            <ul className="divide-y divide-slate-100 text-sm">
              {pending.map(r => (
                <li key={r._id} className="py-2">
                  <p className="font-medium text-slate-900">{requestFacility(r)} · {requestDate(r)}, {requestTime(r)}</p>
                  <p className="text-slate-600">{requestTitle(r)}</p>
                </li>
              ))}
            </ul>
          )}
        </QueryView>
      </Card>
    </div>
  )
}
