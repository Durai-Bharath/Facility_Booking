// Classroom filter used by the booking grid. "KP" rooms are the shared lecture rooms; every other
// room belongs to a department.
export const ROOM_FILTERS = [
  { value: '', label: 'All' },
  { value: 'kp', label: 'KP rooms' },
  { value: 'dept', label: 'Department rooms' },
]

const isKp = facility => facility.name.startsWith('KP')

export function matchesFilter(facility, filter) {
  if (filter === 'kp') return isKp(facility)
  if (filter === 'dept') return !isKp(facility)
  return true
}

/** Filter chips with counts, or none when they would not narrow anything down. */
export function roomFilterChips(rooms) {
  const chips = ROOM_FILTERS
    .map(f => ({ ...f, count: rooms.filter(r => matchesFilter(r, f.value)).length }))
    .filter(f => f.count > 0)
  return chips.length > 2 ? chips : []
}

/** The line under a facility's name: seats and location, whichever are known. */
export function facilitySummary(facility) {
  return [facility.capacity && `${facility.capacity} seats`, facility.location].filter(Boolean).join(' · ')
}
