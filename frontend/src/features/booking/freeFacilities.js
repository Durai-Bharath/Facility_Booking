import { KINDS } from '../../app/facilityTypes'
import { timesOverlap } from '../../lib/campusTime'
import { maintenanceOn } from '../../lib/maintenance'

const during = (rows = [], { startTime, endTime }) => rows.filter(r => timesOverlap(r.startTime, r.endTime, startTime, endTime))

/**
 * The facilities that are free for the whole range on a date, each with `pending`: how many requests compete.
 * usage is GET /admin/usage-status. With a number of seats only rooms that are big enough remain, the closest
 * fit first; otherwise they are in the order of the types, then by name. type: a type key, or '' for all.
 */
export function findFree({ facilities, types, usage, date, range, seats, type }) {
  const order = new Map(types.map((t, i) => [t.key, i]))
  const kindOf = key => types.find(t => t.key === key)?.kind
  return facilities
    .filter(f => order.has(f.type) && (!type || f.type === type))
    .filter(f => !seats || (kindOf(f.type) !== KINDS.EQUIPMENT && f.capacity >= seats))
    .filter(f => !maintenanceOn(f, date) && during(usage[f.name]?.usage, range).length === 0)
    .map(f => ({ ...f, pending: during(usage[f.name]?.pending, range).length }))
    .sort((a, b) => (seats ? a.capacity - b.capacity : 0) || order.get(a.type) - order.get(b.type) || a.name.localeCompare(b.name, undefined, { numeric: true }))
}
