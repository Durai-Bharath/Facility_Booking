import { bookingClosed, todayStr } from '../../lib/campusTime'
import { PERIOD_TIMES } from '../../constants/periods'

/** The eight periods with the user's classes and bookings (from GET /my-day) in each. */
export function periodsWith(items) {
  return PERIOD_TIMES.map(p => ({ ...p, items: items.filter(i => i.periodNo === p.periodNo) }))
}

/** A class or booking that actually uses its room (not freed, not given way to a booking). */
export const takesPlace = item => item.status === 'on'

/** The date a booking calendar opens on: today while a period can still be booked, else the next open date. */
export function defaultBookingDate(dates) {
  const today = todayStr()
  const lastStart = PERIOD_TIMES[PERIOD_TIMES.length - 1].start
  if (dates.includes(today) && !bookingClosed(today, lastStart)) return today
  return dates.find(d => d > today) ?? dates[dates.length - 1]
}
