/**
 * Campus calendar (IST, docs/DECISIONS.md Q15), mirroring backend/src/lib/campusTime.js so the UI
 * offers exactly the dates and periods the server accepts, whatever the browser's time zone.
 */
export const CAMPUS_TIME_ZONE = 'Asia/Kolkata'

/** How many days ahead each role may book or request (Q4); today is day 0. */
export const WINDOW_DAYS = { student_rep: 6, admin: Infinity, default: 60 }

/** Bookings close this many minutes before the start; freeing stays possible until the start. */
export const BOOKING_CUTOFF_MINUTES = 5

export function windowDays(role) {
  return WINDOW_DAYS[role] ?? WINDOW_DAYS.default
}

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: CAMPUS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
})
const timeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: CAMPUS_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function todayStr(now = new Date()) {
  return dateFormatter.format(now)
}

function nowMinutes(now = new Date()) {
  const [h, m] = timeFormatter.format(now).split(':').map(Number)
  return h * 60 + m
}

function minutesOf(time) {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

const toDate = (dateStr) => new Date(`${dateStr}T00:00:00Z`)

/** 0 = Sunday … 6 = Saturday */
export function dayOfWeek(dateStr) {
  return toDate(dateStr).getUTCDay()
}

export function addDays(dateStr, days) {
  const d = toDate(dateStr)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function daysFromToday(dateStr, now = new Date()) {
  return Math.round((toDate(dateStr) - toDate(todayStr(now))) / 86400000)
}

/** True once the campus date and time has been reached. */
export function hasStarted(dateStr, startTime, now = new Date()) {
  const diff = daysFromToday(dateStr, now)
  if (diff !== 0) return diff < 0
  return minutesOf(startTime) <= nowMinutes(now)
}

/** True once it is too late to book something that starts at this campus date and time. */
export function bookingClosed(dateStr, startTime, now = new Date()) {
  return daysFromToday(dateStr, now) * 1440 + minutesOf(startTime) - nowMinutes(now) < BOOKING_CUTOFF_MINUTES
}

/** Whether a role may still book this date (ignoring the time of day). */
export function inBookingWindow(role, dateStr, now = new Date()) {
  const diff = daysFromToday(dateStr, now)
  return diff >= 0 && diff <= windowDays(role)
}

const displayFormatter = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
})

/** '2026-12-21' → 'Mon, 21 Dec 2026' (a calendar date, so no time-zone shift). */
export function formatDate(dateStr) {
  return dateStr ? displayFormatter.format(toDate(dateStr)) : ''
}

/** Whether two HH:MM ranges overlap (touching ends do not). */
export function timesOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd
}
