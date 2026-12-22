/** Facility types as the server stores them, with the names people use. */
export const FACILITY_TYPES = [
  { value: 'room', label: 'Classroom' },
  { value: 'lab', label: 'Laboratory' },
  { value: 'projector', label: 'Projector' },
  { value: 'hall', label: 'Seminar hall' },
]
export const typeLabel = value => FACILITY_TYPES.find(t => t.value === value)?.label ?? value

/** Rooms, labs and halls have a number of seats; projectors don't. */
export const hasCapacity = type => type !== 'projector'

export const EMPTY_FACILITY = { name: '', location: '', capacity: '', features: '' }

/** A facility -> form values. */
export const formFrom = f => ({
  name: f.name,
  location: f.location || '',
  capacity: f.capacity ? String(f.capacity) : '',
  features: (f.features || []).join(', '),
})

/** Form values -> request body fields. features is a comma-separated string in the form. */
export function detailsFromForm({ name, location, capacity, features }, type) {
  return {
    name: name.trim(),
    location: location.trim(),
    ...(hasCapacity(type) && { capacity: Number(capacity) }),
    features: features.split(',').map(f => f.trim()).filter(Boolean),
  }
}

/** Problems with the form, by field. */
export function facilityErrors({ name, capacity, features }, type) {
  const errors = {}
  if (!name.trim()) errors.name = 'Enter a facility name.'
  if (hasCapacity(type) && !(Number.isInteger(Number(capacity)) && Number(capacity) >= 1)) errors.capacity = 'Enter the number of seats.'
  if (features.split(',').filter(f => f.trim()).length > 20) errors.features = 'List at most 20 features.'
  return errors
}

export const describeDetails = f => [f.location, (f.features || []).join(', ')].filter(Boolean).join(' · ')
