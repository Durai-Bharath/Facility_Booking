// The eight teaching periods of a working day (same table as backend/src/services/schedule.js).
export const PERIOD_TIMES = Object.freeze([
  { periodNo: 1, start: '08:30', end: '09:20' },
  { periodNo: 2, start: '09:25', end: '10:15' },
  { periodNo: 3, start: '10:30', end: '11:20' },
  { periodNo: 4, start: '11:25', end: '12:15' },
  { periodNo: 5, start: '13:10', end: '14:00' },
  { periodNo: 6, start: '14:05', end: '14:55' },
  { periodNo: 7, start: '15:00', end: '15:50' },
  { periodNo: 8, start: '15:55', end: '16:45' },
])

export const PERIODS_PER_DAY = PERIOD_TIMES.length

export const WEEKDAY_NAMES = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])

/** "3-2" → { periodNo: 3, day: 2 }, or null if it is not a valid weekday period id. */
export function parsePeriodId(periodId) {
  const match = /^([1-8])-([1-5])$/.exec(String(periodId || ''))
  if (!match) return null
  return { periodNo: Number(match[1]), day: Number(match[2]) }
}

/** Hall bookings use 15-minute slots from 08:00 to 17:00. */
export const HALL_SLOTS = Object.freeze(buildSlots('08:00', '17:00', 15))

function buildSlots(start, end, minutes) {
  const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const toTime = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  const slots = []
  for (let m = toMin(start); m < toMin(end); m += minutes) slots.push({ start: toTime(m), end: toTime(m + minutes) })
  return slots
}
