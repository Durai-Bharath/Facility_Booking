/** Facility types as the server stores them, with the names people use. */
export const FACILITY_TYPES = [
  { value: 'room', label: 'Classroom' },
  { value: 'lab', label: 'Laboratory' },
  { value: 'projector', label: 'Projector' },
  { value: 'hall', label: 'Seminar hall' },
  { value: 'auditorium', label: 'Auditorium' },
]
export const typeLabel = value => FACILITY_TYPES.find(t => t.value === value)?.label ?? value

/** Types whose location, capacity and features are shown to people requesting them. */
export const HAS_DETAILS = ['hall', 'auditorium']

/** Form values -> request body fields. features is a comma-separated string in the form. */
export function detailsFromForm({ location, capacity, features }) {
  return {
    location: location.trim(),
    capacity: capacity === '' ? null : Number(capacity),
    features: features.split(',').map(f => f.trim()).filter(Boolean),
  }
}

/** Problems with the details form, by field. */
export function detailsErrors({ capacity, features }) {
  const errors = {}
  if (capacity !== '' && !(Number.isInteger(Number(capacity)) && Number(capacity) >= 1)) errors.capacity = 'Enter a whole number of seats, or leave it empty.'
  if (features.split(',').filter(f => f.trim()).length > 20) errors.features = 'List at most 20 features.'
  return errors
}

export const describeDetails = f =>
  [f.location, f.capacity ? `${f.capacity} seats` : '', (f.features || []).join(', ')].filter(Boolean).join(' · ')
