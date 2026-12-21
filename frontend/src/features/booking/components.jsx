import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/States'

/** Shown when a booking page is opened without a valid period. */
export function NoPeriodSelected() {
  return (
    <EmptyState title="No period selected">
      Choose a free period on <Link to="/booking" className="font-semibold text-primary underline">My Bookings</Link> first,
      or pick a date and period on <Link to="/facilitywiseBooking" className="font-semibold text-primary underline">Facility Booking</Link>.
    </EmptyState>
  )
}

/** A facility with its free/occupied state for one period and a Book action. */
export function FacilityCard({ name, label, free, busy, onBook }) {
  return (
    <li className={`flex w-44 flex-col items-center gap-2 rounded-xl border-2 p-5 shadow-sm ${free ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}`}>
      <h2 className="text-center text-sm font-bold text-primary">{name}</h2>
      <p className="text-xs font-medium text-slate-600">{label}</p>
      <p className={`text-sm font-semibold ${free ? 'text-green-700' : 'text-red-700'}`}>{free ? 'Free' : 'Occupied'}</p>
      <Button size="sm" disabled={!free} loading={busy} onClick={onBook} aria-label={`Book ${label} ${name}`}>
        {free ? 'Book' : 'Occupied'}
      </Button>
    </li>
  )
}
