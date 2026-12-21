import { useState } from 'react'
import { formatDate, hasStarted } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useConfirm, useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import DayGrid, { EmptyCell } from '../../components/ui/DayGrid'
import FilterChips from '../../components/ui/FilterChips'
import PageHeader from '../../components/layout/PageHeader'
import { TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getAllFacilities, getBookableDates, getUsage } from '../booking/api'
import { FACILITY_FILTERS, facilityLabel, filterChips, matchesFilter } from '../booking/facilityFilters'
import { adminFreeHall, adminFreePeriod } from './api'
import { defaultBookingDate } from '../booking/today'

const PERIOD_TYPES = ['room', 'lab', 'projector']
const VENUE_TYPES = ['hall', 'auditorium']
const PERIOD_FILTERS = FACILITY_FILTERS.filter(f => !VENUE_TYPES.includes(f.value))

/** Who uses which facility on a date; the admin can free a booked period or withdraw a hall booking. */
export default function UsageDashboardPage() {
  const setup = useApi(async () => {
    const [dates, facilities] = await Promise.all([getBookableDates(), getAllFacilities()])
    return { dates, facilities: facilities.sort((a, b) => a.name.localeCompare(b.name)) }
  }, [])

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader description="Bookings and classes per facility on a date. Freeing a booking emails the people affected." />
      <QueryView
        query={setup}
        loadingMessage="Loading facilities..."
        errorTitle="Could not load the dashboard"
        isEmpty={d => d.dates.length === 0}
        empty={<EmptyState title="No generated dates">Generate week timetables under Timetable & Calendar first.</EmptyState>}
      >
        {({ dates, facilities }) => <Usage dates={dates} facilities={facilities} />}
      </QueryView>
    </div>
  )
}

function Usage({ dates, facilities }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [date, setDate] = useState(() => defaultBookingDate(dates))
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const usage = useApi(() => getUsage(date), [date])

  const term = search.trim().toLowerCase()
  const bySearch = f => !term || f.name.toLowerCase().includes(term)
  const periodFacilities = facilities.filter(f => PERIOD_TYPES.includes(f.type))
  const shownPeriod = periodFacilities.filter(f => matchesFilter(f, filter) && bySearch(f))
  const shownVenues = facilities.filter(f => VENUE_TYPES.includes(f.type) && bySearch(f))

  const release = async (title, what, action) => {
    const ok = await confirm({ title, message: `This releases ${what}. The people affected are emailed.`, confirmLabel: 'Free booking', danger: true })
    if (!ok) return
    setBusy(true)
    try {
      const result = await action()
      toast.success(result?.message || 'Booking freed.')
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not free the booking.'))
    } finally {
      setBusy(false)
      usage.reload()
    }
  }

  const freePeriod = (facility, taken) => release(
    `Free ${facility.name} on ${formatDate(date)}?`,
    `period ${taken.periodNo} (${taken.bookedBy}${taken.courseCode ? `, ${taken.courseCode}` : ''})`,
    () => adminFreePeriod({ facilityName: facility.name, type: facility.type, date, periodNo: taken.periodNo }),
  )
  const freeHall = (facility, booking) => release(
    `Withdraw the booking of ${facility.name}?`,
    `the whole booking ${booking.startTime}–${booking.endTime} (${booking.eventName || 'event'}) by ${booking.bookedBy}`,
    () => adminFreeHall({ hallName: facility.name, date, startTime: booking.startTime, endTime: booking.endTime, userId: booking.bookedBy }),
  )

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <Card title="Date" className="shrink-0 self-start" bodyClassName="p-4">
          <CampusDatePicker value={date} dates={dates} onChange={setDate} />
          <p className="mt-3 text-sm font-medium" aria-live="polite">{formatDate(date)}</p>
        </Card>
        <div className="min-w-0 flex-1 space-y-3">
          <TextField label="Search facilities" type="search" placeholder="Search by name" value={search} onChange={e => setSearch(e.target.value)} className="max-w-xs" />
          <p className="text-sm text-slate-600">Each cell shows who booked the period, or whose class it is. Halls and auditoriums are listed below the grid.</p>
        </div>
      </div>

      <div className="min-w-0 space-y-8">
        <QueryView query={usage} loadingMessage="Loading usage..." errorTitle="Could not load usage for this date">
          {byName => (
            <>
              <section aria-labelledby="usage-periods" className="space-y-3">
                <h2 id="usage-periods" className="section-title">Rooms, labs and projectors</h2>
                <FilterChips label="Facility type" options={filterChips(periodFacilities, PERIOD_FILTERS)} value={filter} onChange={setFilter} />
                {shownPeriod.length === 0
                  ? <EmptyState title="No facilities match" />
                  : (
                    <DayGrid
                      caption={`Use of rooms, labs and projectors on ${formatDate(date)}`}
                      facilities={shownPeriod}
                      rowLabel={facilityLabel}
                      renderCell={(f, p) => {
                        const taken = (byName[f.name]?.usage || []).find(u => u.periodNo === p.periodNo)
                        if (!taken) return <EmptyCell label="Free" />
                        return (
                          <div className="space-y-1">
                            <span className="block truncate text-xs font-medium text-slate-900" title={taken.bookedBy}>{taken.bookedBy}</span>
                            {taken.courseCode && <span className="block truncate text-xs text-slate-600">{taken.courseCode}</span>}
                            {!hasStarted(date, p.start) && (
                              <Button size="sm" variant="ghost" className="-ml-2" disabled={busy} onClick={() => freePeriod(f, taken)} aria-label={`Free ${f.name} period ${p.periodNo}`}>Free</Button>
                            )}
                          </div>
                        )
                      }}
                    />
                  )}
              </section>

              <section aria-labelledby="usage-venues" className="space-y-3">
                <h2 id="usage-venues" className="section-title">Halls and auditoriums</h2>
                {shownVenues.length === 0
                  ? <EmptyState title="No halls or auditoriums match" />
                  : (
                    <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {shownVenues.map(f => (
                        <VenueUsage key={f.name} facility={f} bookings={byName[f.name]?.usage || []} date={date} busy={busy} onFree={b => freeHall(f, b)} />
                      ))}
                    </ul>
                  )}
              </section>
            </>
          )}
        </QueryView>
      </div>
    </div>
  )
}

function VenueUsage({ facility, bookings, date, busy, onFree }) {
  const sorted = [...bookings].sort((a, b) => a.startTime.localeCompare(b.startTime))
  return (
    <li className="card">
      <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <h3 className="font-semibold text-slate-900">{facility.name}</h3>
        <span className="text-xs text-slate-600">{facilityLabel(facility)}</span>
      </div>
      {sorted.length === 0
        ? <p className="px-4 py-3 text-sm text-green-800">Free all day</p>
        : (
          <ul className="divide-y divide-slate-100">
            {sorted.map(b => (
              <li key={`${b.startTime}-${b.bookedBy}`} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-28 shrink-0 tabular-nums">{b.startTime}–{b.endTime}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{b.eventName || 'Event'}</span>
                  <span className="block truncate text-xs text-slate-600">{b.bookedBy}</span>
                </span>
                {facility.type === 'hall' && !hasStarted(date, b.startTime) && (
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => onFree(b)} aria-label={`Withdraw ${facility.name} booking at ${b.startTime}`}>Withdraw</Button>
                )}
              </li>
            ))}
          </ul>
        )}
    </li>
  )
}
