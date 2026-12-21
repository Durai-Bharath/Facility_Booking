import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { dayOfWeek, formatDate, hasStarted, todayStr } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { freeMyBooking, getHolidays, getMyWeekPeriods, getSpecialDays } from './api'

const REFRESH_MS = 30_000

/** Today's eight periods for the signed-in user; Faculty and Student Reps can book or free them (Q2d). */
export default function TodayPage() {
  const { user } = useAuth()
  const readOnly = user.role === ROLES.STUDENT
  const date = todayStr()
  const weekday = dayOfWeek(date)
  const isWeekend = weekday === 0 || weekday === 6

  const query = useApi(async () => {
    const [periods, holidays, specialDays] = await Promise.all([getMyWeekPeriods(), getHolidays(), getSpecialDays()])
    return {
      periods: isWeekend ? [] : periods.filter(p => p.day === weekday).sort((a, b) => a.periodNo - b.periodNo),
      holiday: holidays.find(h => h.date === date) || null,
      specialDay: specialDays.find(s => s.date === date) || null,
    }
  }, [date, weekday, isWeekend])

  // Keep the page current while it is open, without blanking it.
  const { reload } = query
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') reload() }, REFRESH_MS)
    return () => clearInterval(id)
  }, [reload])

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={formatDate(date)} description={readOnly ? 'Your timetable for today' : 'Your periods for today'} />
      <QueryView query={query} loadingMessage="Loading your periods..." errorTitle="Could not load today's periods">
        {({ periods, holiday, specialDay }) => {
          if (holiday) {
            return <EmptyState title={`Holiday${holiday.label ? `: ${holiday.label}` : ''}`}>No classes or bookings today.</EmptyState>
          }
          if (specialDay) return <SpecialSaturdayNotice readOnly={readOnly} />
          if (isWeekend) return <EmptyState title="No classes today">It's the weekend.</EmptyState>
          if (periods.length === 0) return <EmptyState title="No periods found">Your week's timetable has not been generated yet. Ask the administrator.</EmptyState>
          return (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {periods.map(period => (
                <PeriodCard key={period.periodNo} period={period} date={date} readOnly={readOnly} onChanged={reload} />
              ))}
            </ul>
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
        : <>This page shows weekdays only. To book for today, use <Link className="font-semibold text-primary underline" to="/facilitywiseBooking">Facility Booking</Link>.</>}
    </EmptyState>
  )
}

function PeriodCard({ period, date, readOnly, onChanged }) {
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [freeing, setFreeing] = useState(false)
  const occupied = !period.free
  const ownBookings = period.ownBookings || []
  const canAct = !readOnly && !hasStarted(date, period.startTime)
  const place = period.roomNo ? `Room: ${period.roomNo}` : period.lab ? `Lab: ${period.lab}` : ''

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
    <li className={`flex flex-col gap-2 rounded-xl border-2 p-4 shadow-sm ${occupied ? 'border-red-200 bg-red-50' : 'border-green-200 bg-green-50'}`}>
      <h2 className="text-base font-bold text-primary">Period {period.periodNo}</h2>
      <p className="text-xs text-slate-600">{period.startTime} – {period.endTime}</p>
      <p className={`text-sm font-semibold ${occupied ? 'text-red-700' : 'text-green-700'}`}>{occupied ? 'Occupied' : 'Free'}</p>
      {occupied && (
        <dl className="space-y-0.5 text-xs text-slate-700">
          {period.staffName && <div><dt className="inline font-semibold">Staff: </dt><dd className="inline">{period.staffName}</dd></div>}
          {period.courseCode && <div><dt className="inline font-semibold">Course: </dt><dd className="inline">{period.courseCode}</dd></div>}
          {place && <div>{place}</div>}
          {period.projector && <div><dt className="inline font-semibold">Projector: </dt><dd className="inline">{period.projector}</dd></div>}
          {ownBookings.length > 0 && <div className="font-semibold text-primary">Booked by you: {ownBookings.join(', ')}</div>}
        </dl>
      )}
      {!readOnly && !canAct && <p className="text-xs text-slate-500">Started — can no longer be changed</p>}
      {canAct && (
        <div className="mt-1 flex flex-wrap gap-2">
          {!occupied && (
            <Button size="sm" onClick={() => navigate(`/rooms?period=${period.periodId}`)}>Book</Button>
          )}
          {occupied && ownBookings.length > 0 && (
            <Button size="sm" variant="secondary" loading={freeing} onClick={handleFree}>Free my booking</Button>
          )}
          {occupied && !period.projector && (
            <Button size="sm" variant="success" onClick={() => navigate(`/projectorlisting?period=${period.periodId}`)}>+ Projector</Button>
          )}
        </div>
      )}
    </li>
  )
}
