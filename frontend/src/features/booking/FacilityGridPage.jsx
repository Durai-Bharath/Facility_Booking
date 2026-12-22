import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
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
import { createBooking, getAllFacilities, getBookableDates, getUsage } from './api'
import { facilitySummary, matchesFilter, roomFilterChips } from './facilityFilters'
import { defaultBookingDate } from './today'
import { useRelease } from './useRelease'

const NOUNS = { room: 'classroom', lab: 'lab', projector: 'projector' }

export const ClassroomsPage = () => <FacilityGridPage key="room" type="room" />
export const LabsPage = () => <FacilityGridPage key="lab" type="lab" />
export const ProjectorsPage = () => <FacilityGridPage key="projector" type="projector" />

/**
 * All facilities of one type and the eight periods of a date. Faculty, CSEA and student reps book free
 * periods within their booking window (Q4). Everyone frees what they are allowed to: their own bookings
 * and classes; the admin, anything.
 */
function FacilityGridPage({ type }) {
  const { user } = useAuth()
  const { role } = user
  const canBook = role !== ROLES.ADMIN
  const noun = NOUNS[type]
  const setup = useApi(async () => {
    const [dates, facilities] = await Promise.all([getBookableDates(), getAllFacilities()])
    return {
      dates: canBook ? dates.filter(d => inBookingWindow(role, d)) : dates,
      facilities: facilities.filter(f => f.type === type).sort((a, b) => a.name.localeCompare(b.name)),
    }
  }, [role, canBook, type])

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        description={canBook
          ? `Pick a date, then book a free period of a ${noun}, or free one of your own.`
          : `Who uses each ${noun} on a date. Free any booking, or one date of a class; the people affected are emailed.`}
      />
      <QueryView
        query={setup}
        loadingMessage={`Loading ${noun}s...`}
        errorTitle={`Could not load the ${noun}s`}
        isEmpty={d => d.dates.length === 0 || d.facilities.length === 0}
        empty={<EmptyState title={`No ${noun}s to show`}>There is no open date, or no {noun} that can be booked.</EmptyState>}
      >
        {({ dates, facilities }) => <Grid type={type} canBook={canBook} dates={dates} facilities={facilities} />}
      </QueryView>
    </div>
  )
}

function Grid({ type, canBook, dates, facilities }) {
  const toast = useToast()
  // ?date= comes from a link on Today's Periods; other dates open on the default.
  const [params] = useSearchParams()
  const [date, setDate] = useState(() => (dates.includes(params.get('date')) ? params.get('date') : defaultBookingDate(dates)))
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
      await createBooking({ date, periodNo, facilityName: facility.name, type })
      toast.success(`${facility.name} booked for ${formatDate(date)}, period ${periodNo}.`)
    } catch (err) {
      toast.error(getErrorMessage(err, 'Booking failed.'))
    } finally {
      setBooking(null)
      usage.reload()
    }
  }

  const renderCell = (byName, f, p) => {
    const item = (byName[f.name]?.usage || []).find(u => u.periodNo === p.periodNo)
    if (item) return <UsedCell item={item} busy={busy} loading={release.busyId === item.id} onFree={() => release.free(item)} />
    if (hasStarted(date, p.start)) return <EmptyCell label="Past" />
    if (!canBook) return <EmptyCell label="Free" />
    return (
      <Button
        size="sm" variant="ghost" className="w-full"
        loading={booking === `${f.name}|${p.periodNo}`} disabled={busy}
        onClick={() => book(f, p.periodNo)} aria-label={`Book ${f.name} period ${p.periodNo}`}
      >
        Book
      </Button>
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
            {canBook && <>Choose <strong>Book</strong> in a free period. </>}
            A used period shows the course and its class, or who booked it. <strong>Free</strong> appears on the ones you may release.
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
            </div>
          ))}
      </QueryView>
    </div>
  )
}

function UsedCell({ item, busy, loading, onFree }) {
  const isClass = item.kind === 'class'
  const lines = isClass ? [item.courseCode, item.classLabel, item.bookedByName] : [item.bookedByName, item.classLabel]
  return (
    <div className="space-y-0.5 text-xs text-slate-600" title={lines.filter(Boolean).join('\n')}>
      <span className="block truncate font-medium text-slate-900">{lines[0]}</span>
      {lines.slice(1).filter(Boolean).map(line => <span key={line} className="block break-words">{line}</span>)}
      {item.canFree && (
        <Button size="sm" variant="danger-ghost" className="-ml-2" loading={loading} disabled={busy} onClick={onFree} aria-label={`Free ${item.facilityName} period ${item.periodNo}`}>Free</Button>
      )}
    </div>
  )
}
