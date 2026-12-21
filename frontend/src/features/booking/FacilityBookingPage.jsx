import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { formatDate, hasStarted, inBookingWindow } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import Card from '../../components/ui/Card'
import DayGrid, { EmptyCell } from '../../components/ui/DayGrid'
import FilterChips from '../../components/ui/FilterChips'
import PageHeader from '../../components/layout/PageHeader'
import { TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { bookFacilityOnDate, getAllFacilities, getBookableDates, getUsage } from './api'
import { facilityLabel, filterChips, matchesFilter } from './facilityFilters'
import { defaultBookingDate } from './today'

const BOOKABLE_TYPES = ['room', 'lab', 'projector']

/** Book a room, lab or projector for any period of a date in the role's booking window (Q4). */
export default function FacilityBookingPage() {
  const { user } = useAuth()
  const setup = useApi(async () => {
    const [dates, facilities] = await Promise.all([getBookableDates(), getAllFacilities()])
    return {
      dates: dates.filter(d => inBookingWindow(user.role, d)),
      facilities: facilities.filter(f => BOOKABLE_TYPES.includes(f.type)).sort((a, b) => a.name.localeCompare(b.name)),
    }
  }, [user.role])

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader description="Pick a date, then book a free period of a room, lab or projector." />
      <QueryView
        query={setup}
        loadingMessage="Loading dates and facilities..."
        errorTitle="Could not load the booking calendar"
        isEmpty={d => d.dates.length === 0}
        empty={<EmptyState title="No dates open for booking">The administrator has not generated timetables for the coming weeks yet.</EmptyState>}
      >
        {({ dates, facilities }) => <BookingGrid dates={dates} facilities={facilities} />}
      </QueryView>
    </div>
  )
}

function BookingGrid({ dates, facilities }) {
  const toast = useToast()
  const [date, setDate] = useState(() => defaultBookingDate(dates))
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(null) // `${name}|${periodNo}` being booked
  const usage = useApi(() => getUsage(date), [date])

  const term = search.trim().toLowerCase()
  const shown = facilities.filter(f => matchesFilter(f, filter) && (!term || f.name.toLowerCase().includes(term)))

  const book = async (facility, period) => {
    setBusy(`${facility.name}|${period.periodNo}`)
    try {
      await bookFacilityOnDate({ date, slot: period.periodNo - 1, facility: facility.name, type: facility.type })
      toast.success(`${facility.name} booked for ${formatDate(date)}, period ${period.periodNo}.`)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Booking failed.'))
    } finally {
      setBusy(null)
      usage.reload()
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <Card title="Date" className="shrink-0 self-start" bodyClassName="p-4">
          <CampusDatePicker value={date} dates={dates} onChange={setDate} />
          <p className="mt-3 text-sm font-medium text-slate-900" aria-live="polite">{formatDate(date)}</p>
          <p className="text-xs text-slate-600">Only dates open for booking can be chosen.</p>
        </Card>
        <div className="min-w-0 flex-1 space-y-4">
          <FilterChips label="Facility type" options={filterChips(facilities)} value={filter} onChange={setFilter} />
          <TextField label="Search facilities" labelHidden type="search" placeholder="Search by name" value={search} onChange={e => setSearch(e.target.value)} className="max-w-xs" />
          <p className="text-sm text-slate-600">Choose <strong>Book</strong> in a free period. A name in a cell is who has booked it, or whose class it is.</p>
        </div>
      </div>
      <div className="min-w-0">
        <QueryView query={usage} loadingMessage="Loading bookings..." errorTitle="Could not load bookings for this date">
          {usageByName => (shown.length === 0
            ? <EmptyState title="No facilities match">Try another type or search.</EmptyState>
            : (
              <div aria-busy={usage.refreshing || undefined}>
                <DayGrid
                  caption={`Facilities and periods on ${formatDate(date)}`}
                  facilities={shown}
                  rowLabel={facilityLabel}
                  renderCell={(f, p) => {
                    const taken = (usageByName[f.name]?.usage || []).find(u => u.periodNo === p.periodNo)
                    if (taken) return <span className="block truncate text-xs text-slate-600" title={`Booked by ${taken.bookedBy}`}>{taken.bookedBy}</span>
                    if (hasStarted(date, p.start)) return <EmptyCell label="Past" />
                    return (
                      <Button
                        size="sm" variant="ghost" className="w-full"
                        loading={busy === `${f.name}|${p.periodNo}`} disabled={busy !== null}
                        onClick={() => book(f, p)} aria-label={`Book ${f.name} period ${p.periodNo}`}
                      >
                        Book
                      </Button>
                    )
                  }}
                />
              </div>
            ))}
        </QueryView>
      </div>
    </div>
  )
}
