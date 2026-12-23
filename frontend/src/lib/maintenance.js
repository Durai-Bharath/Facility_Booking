import { formatDate, todayStr } from './campusTime'

/** The maintenance of a facility that covers a date, if any (same rule as backend/src/services/schedule.js). */
export const maintenanceOn = (facility, date) => facility.maintenance?.find(m => m.from <= date && m.to >= date) ?? null

/** Under way or still to come, soonest first. */
export const upcomingMaintenance = facility => (facility.maintenance || []).filter(m => m.to >= todayStr())

/** "Wed, 23 Dec 2026" or "Wed, 23 Dec 2026 – Thu, 24 Dec 2026" */
export const maintenanceDates = ({ from, to }) => (from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`)
