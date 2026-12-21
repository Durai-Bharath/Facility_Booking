import { dayOfWeek, todayStr } from '../../lib/campusTime'
import { getHolidays, getMyWeekPeriods, getSpecialDays } from './api'

/**
 * The signed-in user's day, in campus time: today's periods (Mon–Fri week view) plus whether today
 * is a holiday or a special working Saturday. Used by Today's Periods and the home summary.
 */
export async function loadToday() {
  const date = todayStr()
  const weekday = dayOfWeek(date)
  const isWeekend = weekday === 0 || weekday === 6
  const [periods, holidays, specialDays] = await Promise.all([getMyWeekPeriods(), getHolidays(), getSpecialDays()])
  return {
    date,
    isWeekend,
    periods: isWeekend ? [] : periods.filter(p => p.day === weekday).sort((a, b) => a.periodNo - b.periodNo),
    holiday: holidays.find(h => h.date === date) || null,
    specialDay: specialDays.find(s => s.date === date) || null,
  }
}

/** Where a period takes place, as text ('' if nowhere yet). */
export function placeOf(period) {
  if (period.roomNo) return `Room ${period.roomNo}`
  if (period.lab) return `Lab ${period.lab}`
  return ''
}
