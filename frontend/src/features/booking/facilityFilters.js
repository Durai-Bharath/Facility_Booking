// Facility-type filter used by the booking grid and the admin usage dashboard.
// "KP" rooms are the shared lecture rooms; every other room belongs to a department.
export const FACILITY_FILTERS = [
  { value: '', label: 'All' },
  { value: 'kp', label: 'KP Room' },
  { value: 'dept', label: 'Department Room' },
  { value: 'lab', label: 'Lab' },
  { value: 'projector', label: 'Projector' },
  { value: 'hall', label: 'Hall' },
]

export function matchesFilter(facility, filter) {
  if (!filter) return true
  if (filter === 'kp') return facility.type === 'room' && facility.name.startsWith('KP')
  if (filter === 'dept') return facility.type === 'room' && !facility.name.startsWith('KP')
  return facility.type === filter
}

export function facilityLabel(facility) {
  if (facility.type === 'room') return facility.name.startsWith('KP') ? 'KP Room' : 'Dept Room'
  return { lab: 'Lab', projector: 'Projector', hall: 'Hall' }[facility.type] || facility.type
}

export const TYPE_STYLES = {
  room: 'bg-blue-50 border-blue-300 text-blue-800',
  lab: 'bg-purple-50 border-purple-300 text-purple-800',
  projector: 'bg-yellow-50 border-yellow-300 text-yellow-800',
  hall: 'bg-cyan-50 border-cyan-300 text-cyan-800',
}
