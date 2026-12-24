import { EVENT_SLOTS } from '../../constants/periods'
import { addDays, bookingClosed, dayOfWeek, inBookingWindow, timesOverlap, todayStr, windowDays } from '../../lib/campusTime'

/** The dates for events. Weekdays, holidays included, from today through the role's window (Q4; a year for admins, who have none), plus special working Saturdays in it. */
export function requestableDates(role, specialDays) {
  const today = todayStr()
  const dates = []
  for (let i = 0; i <= Math.min(windowDays(role), 365); i += 1) {
    const d = addDays(today, i)
    const day = dayOfWeek(d)
    if (day !== 0 && day !== 6) dates.push(d)
  }
  const saturdays = specialDays.map(s => s.date).filter(d => d >= today && inBookingWindow(role, d))
  return [...new Set([...dates, ...saturdays])].sort()
}

const isFree = (slot, bookings) => !bookings.some(b => timesOverlap(b.startTime, b.endTime, slot.start, slot.end))

/** Slot start times that can begin a request: not booked and still open for booking. */
export function freeStarts(bookings, date, slots = EVENT_SLOTS) {
  return slots.filter(s => isFree(s, bookings) && !bookingClosed(date, s.start)).map(s => s.start)
}

/** End times reachable from `start` without crossing a booking (the range must be continuous). */
export function validEnds(start, bookings, slots = EVENT_SLOTS) {
  const ends = []
  const from = slots.findIndex(s => s.start === start)
  if (from < 0) return ends
  for (let i = from; i < slots.length && isFree(slots[i], bookings); i += 1) ends.push(slots[i].end)
  return ends
}

/** Position of a time range on the day's bar, as percentages of the bookable day. */
export function barSegment(startTime, endTime, slots = EVENT_SLOTS) {
  const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const dayStart = toMin(slots[0].start)
  const dayLength = toMin(slots[slots.length - 1].end) - dayStart
  const clamp = v => Math.min(100, Math.max(0, v))
  const left = clamp(((toMin(startTime) - dayStart) / dayLength) * 100)
  const right = clamp(((toMin(endTime) - dayStart) / dayLength) * 100)
  return { left, width: Math.max(0, right - left) }
}

/** How many pending requests share time with a range. */
export const countOverlapping = (pending, startTime, endTime) => pending.filter(p => timesOverlap(p.startTime, p.endTime, startTime, endTime)).length
