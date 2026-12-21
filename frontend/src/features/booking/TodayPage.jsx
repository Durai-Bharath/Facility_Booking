import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { formatDate, hasStarted, todayStr } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { freeMyBooking } from './api'
import { loadToday, placeOf } from './today'

const REFRESH_MS = 30_000

/** Today's eight periods for the signed-in user; Faculty and Student Reps can book or free them (Q2d). */
export default function TodayPage() {
  const { user } = useAuth()
  const readOnly = user.role === ROLES.STUDENT
  const date = todayStr()
  const query = useApi(loadToday, [date])

  // Keep the page current while it is open, without blanking it.
  const { reload } = query
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') reload() }, REFRESH_MS)
    return () => clearInterval(id)
  }, [reload])

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader description={`${formatDate(date)} · ${readOnly ? 'your classes today' : 'book a room, lab or projector for a free or upcoming period'}`} />
      <QueryView query={query} loadingMessage="Loading your periods..." errorTitle="Could not load today's periods">
        {({ periods, holiday, specialDay, isWeekend }) => {
          if (holiday) {
            return <EmptyState title={`Holiday${holiday.label ? `: ${holiday.label}` : ''}`}>No classes or bookings today.</EmptyState>
          }
          if (specialDay) return <SpecialSaturdayNotice readOnly={readOnly} />
          if (isWeekend) return <EmptyState title="No classes today">It's the weekend.</EmptyState>
          if (periods.length === 0) return <EmptyState title="No periods found">Your week's timetable has not been generated yet. Ask the administrator.</EmptyState>
          return (
            <ol className="card divide-y divide-slate-100" aria-label="Today's periods">
              {periods.map(period => (
                <PeriodRow key={period.periodNo} period={period} date={date} readOnly={readOnly} onChanged={reload} />
              ))}
            </ol>
          )
        }}
      </QueryView>
    </div>
  )
}

function SpecialSaturdayNotice({ readOnly }) {
  return (
    <EmptyState title="Today is a special working Saturday">
      {readOnly
        ? 'Check with your faculty for today\'s schedule.'
        : <>This page shows weekdays only. To book for today, use <Link to="/facilitywiseBooking">Facility Booking</Link>.</>}
    </EmptyState>
  )
}

function PeriodRow({ period, date, readOnly, onChanged }) {
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [freeing, setFreeing] = useState(false)
  const occupied = !period.free
  const ownBookings = period.ownBookings || []
  const started = hasStarted(date, period.startTime)
  const canAct = !readOnly && !started
  const place = placeOf(period)

  const handleFree = async () => {
    const ok = await confirm({
      title: `Free your booking for period ${period.periodNo}?`,
      message: `${ownBookings.join(', ')} will be released and others can book it.`,
      confirmLabel: 'Free booking',
      danger: true,
    })
    if (!ok) return
    setFreeing(true)
    try {
      await freeMyBooking(period.periodId)
      toast.success(`Period ${period.periodNo}: your booking was released.`)
      onChanged()
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not free this period.'))
    } finally {
      setFreeing(false)
    }
  }

  return (
    <li className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:gap-6 sm:px-6 ${started ? 'bg-slate-50/70' : ''}`}>
      <div className="w-28 shrink-0">
        <h2 className="text-sm font-semibold text-slate-900">Period {period.periodNo}</h2>
        <p className="text-xs tabular-nums text-slate-600">{period.startTime} – {period.endTime}</p>
      </div>

      <div className="min-w-0 flex-1 text-sm">
        {occupied ? (
          <>
            <p className="font-medium text-slate-900">
              {period.courseCode || 'Booked'}{period.staffName && <span className="font-normal text-slate-600"> · {period.staffName}</span>}
            </p>
            <p className="text-slate-600">
              {[place, period.projector && `Projector ${period.projector}`].filter(Boolean).join(' · ') || 'No room assigned'}
            </p>
            {ownBookings.length > 0 && <p className="mt-0.5 text-xs font-semibold text-brand-800">Booked by you: {ownBookings.join(', ')}</p>}
          </>
        ) : (
          <p className="font-medium text-green-800">Free period</p>
        )}
        {!readOnly && started && <p className="mt-0.5 text-xs text-slate-500">Started — can no longer be changed</p>}
      </div>

      {canAct && (
        <div className="flex flex-wrap gap-2 sm:justify-end">
          {!occupied && (
            <Button size="sm" onClick={() => navigate(`/rooms?period=${period.periodId}`)}>Book room or lab</Button>
          )}
          {occupied && !period.projector && (
            <Button size="sm" variant="secondary" onClick={() => navigate(`/projectorlisting?period=${period.periodId}`)}>Add projector</Button>
          )}
          {occupied && ownBookings.length > 0 && (
            <Button size="sm" variant="danger-ghost" loading={freeing} onClick={handleFree}>Free my booking</Button>
          )}
        </div>
      )}
    </li>
  )
}
