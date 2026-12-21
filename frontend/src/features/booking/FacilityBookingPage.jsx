import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { PERIOD_TIMES } from '../../constants/periods'
import { formatDate, hasStarted, inBookingWindow, todayStr } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { bookFacilityOnDate, getAllFacilities, getBookableDates, getUsage } from './api'
import { FACILITY_FILTERS, TYPE_STYLES, facilityLabel, matchesFilter } from './facilityFilters'

const BOOKABLE_TYPES = ['room', 'lab', 'projector']

/** Book a room, lab or projector for any period of a date in the role's booking window (Q4). */
export default function FacilityBookingPage() {
  const { user } = useAuth()
  const setup = useApi(async () => {
    const [dates, facilities] = await Promise.all([getBookableDates(), getAllFacilities()])
    return {
      dates: dates.filter(d => inBookingWindow(user.role, d)),
      facilities: facilities.filter(f => BOOKABLE_TYPES.includes(f.type)),
    }
  }, [user.role])

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Facility Booking" description="Pick a date, then book a free period of a room, lab or projector." />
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
  const today = todayStr()
  const [date, setDate] = useState(dates.includes(today) ? today : dates[0])
  const [filter, setFilter] = useState('')
  const usage = useApi(() => getUsage(date), [date])
  const shown = facilities.filter(f => matchesFilter(f, filter))
  const filters = FACILITY_FILTERS.filter(f => f.value !== 'hall')

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start gap-8">
        <div>
          <p className="mb-1 text-sm font-semibold text-slate-700" id="booking-date-label">Date: {formatDate(date)}</p>
          <div aria-labelledby="booking-date-label"><CampusDatePicker value={date} dates={dates} onChange={setDate} /></div>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="facility-filter" className="text-sm font-semibold text-slate-700">Facility type</label>
          <select
            id="facility-filter" value={filter} onChange={e => setFilter(e.target.value)}
            className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            {filters.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </div>
      </div>

      <QueryView query={usage} loadingMessage="Loading bookings..." errorTitle="Could not load bookings for this date">
        {usageByName => (shown.length === 0
          ? <EmptyState title="No facilities match this filter" />
          : (
            <ul className="flex flex-col gap-4" aria-busy={usage.refreshing || undefined}>
              {shown.map(f => (
                <FacilityRow key={f.name} facility={f} date={date} usage={usageByName[f.name]?.usage || []} onBooked={usage.reload} />
              ))}
            </ul>
          ))}
      </QueryView>
    </>
  )
}

function FacilityRow({ facility, date, usage, onBooked }) {
  const toast = useToast()
  const [busySlot, setBusySlot] = useState(null)

  const book = async index => {
    setBusySlot(index)
    try {
      await bookFacilityOnDate({ date, slot: index, facility: facility.name, type: facility.type })
      toast.success(`${facility.name} booked for ${formatDate(date)}, period ${index + 1}.`)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Booking failed.'))
    } finally {
      setBusySlot(null)
      onBooked()
    }
  }

  return (
    <li className={`rounded-xl border-2 p-4 ${TYPE_STYLES[facility.type]}`}>
      <h2 className="mb-3 text-center font-bold">{facilityLabel(facility)} — {facility.name}</h2>
      <ol className="flex flex-wrap gap-2">
        {PERIOD_TIMES.map((p, index) => {
          const taken = usage.find(u => u.periodNo === p.periodNo)
          const open = !taken && !hasStarted(date, p.start)
          return (
            <li key={p.periodNo} className={`min-w-[100px] rounded-lg border px-2 py-2 text-center text-xs ${taken ? 'border-red-300 bg-red-100' : 'border-slate-200 bg-white'}`}>
              <div className="font-semibold text-slate-900">P{p.periodNo}</div>
              <div className="text-slate-600">{p.start}–{p.end}</div>
              <div className={taken ? 'font-medium text-red-700' : 'text-green-700'}>{taken ? taken.bookedBy : 'Free'}</div>
              {open && (
                <Button
                  size="sm" className="mt-1 !px-2 !py-0.5" loading={busySlot === index} disabled={busySlot !== null}
                  onClick={() => book(index)} aria-label={`Book ${facility.name} period ${p.periodNo}`}
                >
                  Book
                </Button>
              )}
            </li>
          )
        })}
      </ol>
    </li>
  )
}
