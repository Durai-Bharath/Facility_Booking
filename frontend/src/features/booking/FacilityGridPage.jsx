import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { typeLabel } from '../../app/facilityTypes'
import { ROLES } from '../../constants/roles'
import { BOOKING_CUTOFF_MINUTES, bookingClosed, formatDate, hasStarted, inBookingWindow, timesOverlap } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import Card from '../../components/ui/Card'
import DayGrid, { EmptyCell } from '../../components/ui/DayGrid'
import FilterChips from '../../components/ui/FilterChips'
import PendingBadge from '../../components/ui/PendingBadge'
import PageHeader from '../../components/layout/PageHeader'
import { TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { createBooking, getAllFacilities, getBookableDates, getUsage } from './api'
import { facilitySummary, matchesFilter, roomFilterChips } from './facilityFilters'
import { defaultBookingDate } from './today'
import { useRelease } from './useRelease'

/**
 * All facilities of one type ({ key, name }) and the eight periods of a date. Faculty and admins book free
 * periods for a class, and free what they are allowed to: their own bookings and classes; the admin, anything.
 * A free period shows how many requests for it are waiting; a direct booking wins over them.
 */
export default function FacilityGridPage({ type, picker }) {
  const { user } = useAuth()
  const { role } = user
  const noun = typeLabel(type).toLowerCase()
  const setup = useApi(async () => {
    const [dates, facilities] = await Promise.all([getBookableDates(), getAllFacilities()])
    return {
      dates: dates.filter(d => inBookingWindow(role, d)),
      facilities: facilities.filter(f => f.type === type.key).sort((a, b) => a.name.localeCompare(b.name)),
    }
  }, [role, type.key])

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        description={role === ROLES.ADMIN
          ? 'Who uses which facility on a date. Book a free period for a class, or free any booking, class date or event; the people affected are emailed.'
          : 'Pick a date, then book a free period for a class, or free one of your own. For an event, use Event Booking.'}
      />
      {picker && <div className="mb-6">{picker}</div>}
      <QueryView
        query={setup}
        loadingMessage={`Loading ${noun}...`}
        errorTitle={`Could not load the ${noun}`}
        isEmpty={d => d.dates.length === 0 || d.facilities.length === 0}
        empty={<EmptyState title={`No ${noun} to show`}>There is no open date, or nothing of this type that can be booked.</EmptyState>}
      >
        {({ dates, facilities }) => <Grid type={type.key} dates={dates} facilities={facilities} />}
      </QueryView>
    </div>
  )
}

function Grid({ type, dates, facilities }) {
  const toast = useToast()
  // Kept in the address, so a link can open a date and it stays when the facility type changes.
  const [params, setParams] = useSearchParams()
  const date = dates.includes(params.get('date')) ? params.get('date') : defaultBookingDate(dates)
  const setDate = value => setParams({ date: value }, { replace: true })
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [booking, setBooking] = useState(null) // `${name}|${periodNo}` being booked
  const usage = useApi(() => getUsage(date), [date])
  const release = useRelease(date, usage.reload)
  const chips = type === 'room' ? roomFilterChips(facilities) : []
  const busy = booking !== null || release.busyId !== null

  const term = search.trim().toLowerCase()
  const shown = facilities.filter(f => matchesFilter(f, filter) && (!term || f.name.toLowerCase().includes(term)))

  const book = async (facility, periodNo) => {
    setBooking(`${facility.name}|${periodNo}`)
    try {
      await createBooking({ date, periodNo, facilityName: facility.name })
      toast.success(`${facility.name} booked for ${formatDate(date)}, period ${periodNo}.`)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Booking failed.'))
    } finally {
      setBooking(null)
      usage.reload()
    }
  }

  const renderCell = (byName, f, p) => {
    const during = row => timesOverlap(row.startTime, row.endTime, p.start, p.end)
    const items = (byName[f.name]?.usage || []).filter(during)
    if (items.length > 0) {
      return <div className="space-y-2">{items.map(item => <UsedCell key={item.id} item={item} name={f.name} busy={busy} loading={release.busyId === item.id} onFree={() => release.free(item)} />)}</div>
    }
    if (bookingClosed(date, p.start)) return <EmptyCell label={hasStarted(date, p.start) ? 'Past' : 'Closed'} />
    const pending = (byName[f.name]?.pending || []).filter(during).length
    return (
      <div className="text-center">
        <Button
          size="sm" variant="ghost" className="w-full"
          loading={booking === `${f.name}|${p.periodNo}`} disabled={busy}
          onClick={() => book(f, p.periodNo)} aria-label={`Book ${f.name} period ${p.periodNo}${pending ? `, ${pending} pending` : ''}`}
        >
          Book
        </Button>
        <PendingBadge count={pending} />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        <Card title="Date" className="shrink-0 self-start" bodyClassName="p-4">
          <CampusDatePicker value={date} dates={dates} onChange={setDate} />
          <p className="mt-3 text-sm font-medium text-slate-900" aria-live="polite">{formatDate(date)}</p>
        </Card>
        <div className="min-w-0 flex-1 space-y-4">
          {chips.length > 0 && <FilterChips label="Kind of room" options={chips} value={filter} onChange={setFilter} />}
          <TextField label="Search by name" labelHidden type="search" placeholder="Search by name" value={search} onChange={e => setSearch(e.target.value)} className="max-w-xs" />
          <p className="text-sm text-slate-600">
            Choose <strong>Book</strong> in a free period, up to {BOOKING_CUTOFF_MINUTES} minutes before it starts.{' '}
            <strong>Free</strong> appears on the ones you may release. <strong>Pending</strong> counts the requests waiting for the administrator; your booking goes first and rejects them.
          </p>
        </div>
      </div>
      <QueryView query={usage} loadingMessage="Loading bookings..." errorTitle="Could not load bookings for this date">
        {byName => (shown.length === 0
          ? <EmptyState title="Nothing matches">Try another search.</EmptyState>
          : (
            <div aria-busy={usage.refreshing || undefined}>
              <DayGrid
                caption={`Use on ${formatDate(date)}, by period`}
                facilities={shown}
                rowLabel={facilitySummary}
                renderCell={(f, p) => renderCell(byName, f, p)}
              />
              <EventList rows={shown.flatMap(f => (byName[f.name]?.usage || []).filter(u => u.kind === 'event'))} busy={busy} release={release} />
            </div>
          ))}
      </QueryView>
    </div>
  )
}

/** The events of the date with their exact times, which don't follow the periods. */
function EventList({ rows, busy, release }) {
  if (rows.length === 0) return null
  return (
    <Card title="Events on this date" className="mt-6" bodyClassName="">
      <ul className="divide-y divide-slate-100">
        {rows.map(e => (
          <li key={e.id} className="flex items-center gap-3 px-4 py-3 text-sm sm:px-6">
            <span className="w-28 shrink-0 tabular-nums">{e.startTime}–{e.endTime}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-slate-900">{e.eventName}</span>
              <span className="block truncate text-xs text-slate-600">{e.facilityName} · {e.bookedByName}</span>
            </span>
            {e.canFree && <Button size="sm" variant="danger-ghost" loading={release.busyId === e.id} disabled={busy} onClick={() => release.free(e)} aria-label={`Cancel ${e.eventName} in ${e.facilityName}`}>Cancel event</Button>}
          </li>
        ))}
      </ul>
    </Card>
  )
}

const cellLines = item => ({
  class: [item.courseCode, item.classLabel, item.bookedByName],
  booking: [item.courseCode || item.bookedByName, item.classLabel, item.courseCode && (item.facultyName || item.bookedByName)],
  event: [item.eventName, `${item.startTime}–${item.endTime}`, item.bookedByName],
}[item.kind])

function UsedCell({ item, name, busy, loading, onFree }) {
  const lines = cellLines(item)
  return (
    <div className="space-y-0.5 text-xs text-slate-600" title={lines.filter(Boolean).join('\n')}>
      <span className="block truncate font-medium text-slate-900">{lines[0]}</span>
      {lines.slice(1).filter(Boolean).map(line => <span key={line} className="block break-words">{line}</span>)}
      {item.canFree && item.kind !== 'event' && (
        <Button size="sm" variant="danger-ghost" className="-ml-2" loading={loading} disabled={busy} onClick={onFree} aria-label={`Free ${name} period ${item.periodNo}`}>Free</Button>
      )}
    </div>
  )
}
