import { Link } from 'react-router-dom'
import Button from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/States'

/** Shown when a booking page is opened without a valid period. */
export function NoPeriodSelected() {
  return (
    <EmptyState title="No period selected">
      Choose a free period on <Link to="/booking">Today&apos;s Periods</Link> first,
      or pick a date and period on <Link to="/facilitywiseBooking">Facility Booking</Link>.
    </EmptyState>
  )
}

/**
 * A list of facilities for one period: free ones can be booked, booked ones say so.
 * items: [{ key, name, kind, free }]. Free ones come first.
 */
export function FacilityPicker({ title, items, busyKey, onBook }) {
  const sorted = [...items].sort((a, b) => Number(b.free) - Number(a.free) || a.name.localeCompare(b.name))
  const freeCount = items.filter(i => i.free).length
  return (
    <section aria-labelledby={`picker-${title}`} className="card">
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-6">
        <h2 id={`picker-${title}`} className="section-title">{title}</h2>
        <p className="text-sm text-slate-600">{freeCount} of {items.length} free</p>
      </div>
      <ul className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0">
        {sorted.map(item => (
          <li key={item.key} className="flex items-center justify-between gap-3 px-4 py-3 sm:border-b sm:border-slate-100 sm:px-6">
            <span className="min-w-0">
              <span className="block truncate font-medium text-slate-900">{item.name}</span>
              <span className={`text-xs ${item.free ? 'text-green-800' : 'text-slate-500'}`}>{item.free ? 'Free' : 'Already booked'}</span>
            </span>
            {item.free && (
              <Button size="sm" loading={busyKey === item.key} disabled={busyKey != null} onClick={() => onBook(item)} aria-label={`Book ${item.kind} ${item.name}`}>
                Book
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
