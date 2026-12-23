export const EMPTY_FACILITY = { name: '', location: '', capacity: '', features: '' }

/** A facility -> form values. */
export const formFrom = f => ({
  name: f.name,
  location: f.location || '',
  capacity: f.capacity ? String(f.capacity) : '',
  features: (f.features || []).join(', '),
})

/** Form values -> request body fields. seats: whether this type has a capacity. features is a comma-separated string in the form. */
export function detailsFromForm({ name, location, capacity, features }, seats) {
  return {
    name: name.trim(),
    location: location.trim(),
    ...(seats && { capacity: Number(capacity) }),
    features: features.split(',').map(f => f.trim()).filter(Boolean),
  }
}

/** Problems with the form, by field. seats: whether this type has a capacity. */
export function facilityErrors({ name, capacity, features }, seats) {
  const errors = {}
  if (!name.trim()) errors.name = 'Enter a facility name.'
  if (seats && !(Number.isInteger(Number(capacity)) && Number(capacity) >= 1)) errors.capacity = 'Enter the number of seats.'
  if (features.split(',').filter(f => f.trim()).length > 20) errors.features = 'List at most 20 features.'
  return errors
}

export const describeDetails = f => [f.location, (f.features || []).join(', ')].filter(Boolean).join(' · ')
