import { todayStr } from './campusTime'

// Holidays as the API lists them: [{ date, label }].

export const holidayOn = (holidays, date) => holidays.find(h => h.date === date)

/** "Holiday: Pongal" */
export const holidayName = ({ label }) => `Holiday${label ? `: ${label}` : ''}`

/** The dates of the holidays from today on. */
export const upcomingHolidays = holidays => holidays.map(h => h.date).filter(d => d >= todayStr())
