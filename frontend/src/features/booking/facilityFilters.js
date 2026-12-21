// Facility-type filter used by the booking grid and the admin usage dashboard.
// "KP" rooms are the shared lecture rooms; every other room belongs to a department.
export const FACILITY_FILTERS = [
  { value: '', label: 'All' },
  { value: 'kp', label: 'KP rooms' },
  { value: 'dept', label: 'Department rooms' },
  { value: 'lab', label: 'Labs' },
  { value: 'projector', label: 'Projectors' },
  { value: 'hall', label: 'Halls' },
  { value: 'auditorium', label: 'Auditoriums' },
]

export function matchesFilter(facility, filter) {
  if (!filter) return true
  if (filter === 'kp') return facility.type === 'room' && facility.name.startsWith('KP')
  if (filter === 'dept') return facility.type === 'room' && !facility.name.startsWith('KP')
  return facility.type === filter
}

export function facilityLabel(facility) {
  if (facility.type === 'room') return facility.name.startsWith('KP') ? 'KP room' : 'Department room'
  return { lab: 'Lab', projector: 'Projector', hall: 'Hall', auditorium: 'Auditorium' }[facility.type] || facility.type
}

/** Filter chips for the given facilities, with counts; only types that occur (plus All) are offered. */
export function filterChips(facilities, filters = FACILITY_FILTERS) {
  return filters
    .map(f => ({ ...f, count: facilities.filter(x => matchesFilter(x, f.value)).length }))
    .filter(f => f.value === '' || f.count > 0)
}
