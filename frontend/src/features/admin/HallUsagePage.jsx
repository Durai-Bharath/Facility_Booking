import { useMemo, useState } from 'react'
import { hallTypeKeys, useFacilityTypes } from '../../app/facilityTypes'
import { formatDate, hasStarted } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getBookableDates, getUsage } from '../booking/api'
import { facilitySummary } from '../booking/facilityFilters'
import { defaultBookingDate } from '../booking/today'
import { getHalls } from '../requests/api'
import { adminFreeHall } from './api'

/** Hall bookings on a date; the admin can withdraw one. */
export default function HallUsagePage() {
  const { types } = useFacilityTypes()
  const typeKeys = useMemo(() => hallTypeKeys(types), [types])
  const setup = useApi(async () => {
    const [dates, halls] = await Promise.all([getBookableDates(), getHalls(typeKeys)])
    return { dates, halls: halls.sort((a, b) => a.name.localeCompare(b.name)) }
  }, [typeKeys])

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader description="Confirmed hall bookings on a date. Withdrawing one emails the person who booked it." />
      <QueryView
        query={setup} loadingMessage="Loading halls..." errorTitle="Could not load the halls"
        isEmpty={d => d.dates.length === 0 || d.halls.length === 0}
        empty={<EmptyState title="No halls to show">Add a hall under Manage Facilities first.</EmptyState>}
      >
        {({ dates, halls }) => <Usage dates={dates} halls={halls} />}
      </QueryView>
    </div>
  )
}

function Usage({ dates, halls }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [date, setDate] = useState(() => defaultBookingDate(dates))
  const [busy, setBusy] = useState(false)
  const usage = useApi(() => getUsage(date), [date])

  const withdraw = async (hall, booking) => {
    const ok = await confirm({
      title: `Withdraw the booking of ${hall.name}?`,
      message: `${booking.startTime}–${booking.endTime} (${booking.eventName || 'event'}) by ${booking.bookedByName} is cancelled and the hall released.`,
      confirmLabel: 'Withdraw booking',
      danger: true,
    })
    if (!ok) return
    setBusy(true)
    try {
      const { startTime, endTime, bookedBy: userId } = booking
      toast.success((await adminFreeHall({ hallName: hall.name, date, startTime, endTime, userId })).message)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not withdraw the booking.'))
    } finally {
      setBusy(false)
      usage.reload()
    }
  }

  return (
    <div className="flex flex-col gap-6 md:flex-row md:items-start">
      <Card title="Date" className="shrink-0 self-start" bodyClassName="p-4">
        <CampusDatePicker value={date} dates={dates} onChange={setDate} />
        <p className="mt-3 text-sm font-medium" aria-live="polite">{formatDate(date)}</p>
      </Card>
      <div className="min-w-0 flex-1">
        <QueryView query={usage} loadingMessage="Loading bookings..." errorTitle="Could not load bookings for this date">
          {byName => (
            <ul className="space-y-4">
              {halls.map(h => <HallCard key={h.name} hall={h} bookings={byName[h.name]?.usage || []} date={date} busy={busy} onWithdraw={b => withdraw(h, b)} />)}
            </ul>
          )}
        </QueryView>
      </div>
    </div>
  )
}

function HallCard({ hall, bookings, date, busy, onWithdraw }) {
  const sorted = [...bookings].sort((a, b) => a.startTime.localeCompare(b.startTime))
  return (
    <li className="card">
      <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <h2 className="font-semibold text-slate-900">{hall.name}</h2>
        <span className="text-xs text-slate-600">{facilitySummary(hall)}</span>
      </div>
      {sorted.length === 0
        ? <p className="px-4 py-3 text-sm text-green-800">Free all day</p>
        : (
          <ul className="divide-y divide-slate-100">
            {sorted.map(b => (
              <li key={b.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-28 shrink-0 tabular-nums">{b.startTime}–{b.endTime}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{b.eventName || 'Event'}</span>
                  <span className="block truncate text-xs text-slate-600">{b.bookedByName}</span>
                </span>
                {!hasStarted(date, b.startTime) && (
                  <Button size="sm" variant="danger-ghost" disabled={busy} onClick={() => onWithdraw(b)} aria-label={`Withdraw ${hall.name} booking at ${b.startTime}`}>Withdraw</Button>
                )}
              </li>
            ))}
          </ul>
        )}
    </li>
  )
}
