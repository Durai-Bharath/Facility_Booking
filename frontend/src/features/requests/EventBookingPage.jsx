import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { typeLabel } from '../../app/facilityTypes'
import { ROLES } from '../../constants/roles'
import { formatDate } from '../../lib/campusTime'
import { holidayName, holidayOn } from '../../lib/holidays'
import { maintenanceOn } from '../../lib/maintenance'
import { useApi } from '../../hooks/useApi'
import Card from '../../components/ui/Card'
import CampusDatePicker from '../../components/ui/CampusDatePicker'
import Notice from '../../components/ui/Notice'
import PendingBadge from '../../components/ui/PendingBadge'
import PageHeader from '../../components/layout/PageHeader'
import { TextField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getAllFacilities, getHolidays, getSpecialDays, getUsage } from '../booking/api'
import { closedNote } from '../booking/facilityFilters'
import { FacilityCards } from './components'
import EventDialog from './EventDialog'
import { freeStarts, requestableDates } from './eventSlots'

const NOTHING = { usage: [], pending: [] }

/**
 * Any facility for an event, for a continuous time range. Admins and faculty book it directly; CSEA sends a
 * request, which an admin accepts or rejects. Faculty and CSEA attach a supporting PDF.
 */
export default function EventBookingPage({ type, picker }) {
  const { user } = useAuth()
  const setup = useApi(async () => {
    const [facilities, specialDays, holidays] = await Promise.all([getAllFacilities(), getSpecialDays(), getHolidays()])
    return {
      holidays,
      facilities: facilities.filter(f => f.type === type.key).sort((a, b) => a.name.localeCompare(b.name)),
      dates: requestableDates(user.role, specialDays),
    }
  }, [user.role, type.key])
  const [sent, setSent] = useState(null)
  const isAdmin = user.role === ROLES.ADMIN
  const direct = user.role !== ROLES.CSEA
  const noun = typeLabel(type).toLowerCase()

  // The facility list can be long: bring the confirmation into view.
  const confirmation = useRef(null)
  useEffect(() => { if (sent) confirmation.current?.scrollIntoView?.({ block: 'start' }) }, [sent])

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        description={direct
          ? 'Book a facility for an event. Pick a date, choose a facility, then enter the time and the event. The booking is confirmed at once.'
          : 'Request a facility for an event. Pick a date, choose a facility, then enter the time and the event and attach the supporting PDF. The administrator accepts or rejects it.'}
      />
      {picker}
      {sent && (
        <div ref={confirmation} className="scroll-mt-20">
          <Notice kind="success" role="status" title={`${sent.confirmed ? 'Booked:' : 'Request sent for'} ${sent.facilityName} on ${formatDate(sent.date)}, ${sent.startTime}–${sent.endTime}.`}>
            {sent.confirmed
              ? <>See or cancel it in {isAdmin ? <Link to={`/book/${type.key}?date=${sent.date}`}>Academic Booking</Link> : <Link to="/messages">My Event Bookings</Link>}.</>
              : <>It is waiting for approval. Follow it in <Link to="/messages">My Requests</Link>.</>}
          </Notice>
        </div>
      )}
      <QueryView
        query={setup}
        loadingMessage={`Loading ${noun}...`}
        errorTitle={`Could not load the ${noun}`}
        isEmpty={d => d.facilities.length === 0 || d.dates.length === 0}
        empty={<EmptyState title={`No ${noun} available`}>{isAdmin ? 'Add one under Manage Facilities first.' : 'Ask the administrator to add one.'}</EmptyState>}
      >
        {({ facilities, dates, holidays }) => (
          <EventForm holidays={holidays} facilities={facilities} dates={dates} direct={direct} onSent={setSent} />
        )}
      </QueryView>
    </div>
  )
}

const SEARCH_FROM = 7 // facilities; fewer fit on the screen

/** Date on the left, facilities on the right. Choosing a facility opens its details in a dialog, however long the list is. */
function EventForm({ holidays, facilities, dates, direct, onSent }) {
  const [date, setDate] = useState(dates[0])
  const [search, setSearch] = useState('')
  const [chosen, setChosen] = useState(null)
  const usage = useApi(() => getUsage(date), [date])
  const holiday = holidayOn(holidays, date)
  const term = search.trim().toLowerCase()
  const shown = facilities.filter(f => f.name.toLowerCase().includes(term))

  const handleSent = result => {
    setChosen(null)
    onSent(result)
  }

  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[auto_1fr]">
      <Card title="1. Date" className="self-start md:sticky md:top-20" bodyClassName="p-4">
        <CampusDatePicker value={date} dates={dates} onChange={setDate} />
        <p className="mt-3 text-sm font-medium" aria-live="polite">{formatDate(date)}</p>
        {holiday && <p className="mt-1 max-w-60 text-sm text-slate-600">{holidayName(holiday)}. Events can still be booked.</p>}
      </Card>
      <section className="min-w-0 space-y-4" aria-labelledby="choose-facility">
        <h2 id="choose-facility" className="section-title">2. Choose a facility</h2>
        {facilities.length >= SEARCH_FROM && (
          <TextField label="Search by name" labelHidden type="search" placeholder="Search by name" value={search} onChange={e => setSearch(e.target.value)} className="max-w-xs" />
        )}
        <QueryView query={usage} loadingMessage="Loading what is booked..." errorTitle="Could not load what is booked on this date">
          {byName => (
            <>
              {shown.length === 0
                ? <EmptyState title="Nothing matches">Try another search.</EmptyState>
                : (
                  <FacilityCards
                    facilities={shown} actionLabel={direct ? 'Book' : 'Request'} onChoose={setChosen}
                    unavailable={f => (maintenanceOn(f, date) && 'Closed') || (freeStarts((byName[f.name] ?? NOTHING).usage, date).length === 0 && 'No free time')}
                    noteFor={f => (maintenanceOn(f, date) ? <span className="mt-1 block text-xs text-amber-800">{closedNote(f, date)}</span> : <DayNote {...(byName[f.name] ?? NOTHING)} />)}
                  />
                )}
              {chosen && <EventDialog facility={chosen} date={date} {...byName[chosen.name]} onClose={() => setChosen(null)} onSent={handleSent} onChanged={usage.reload} />}
            </>
          )}
        </QueryView>
      </section>
    </div>
  )
}

/** On a facility's card: how full the day is, and how many requests are waiting. */
function DayNote({ usage, pending }) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs">
      <span className={usage.length ? 'text-slate-600' : 'text-green-800'}>{usage.length ? `Booked ${usage.length} ${usage.length === 1 ? 'time' : 'times'} on this date` : 'Free all day'}</span>
      <PendingBadge count={pending.length} />
    </span>
  )
}
