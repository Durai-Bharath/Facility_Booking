import { KINDS, useFacilityTypes } from '../../../app/facilityTypes'
import SetupList from '../academic/SetupList'

const KIND_OPTIONS = [
  { value: KINDS.PLACE, label: 'Place: a room for classes and events, has seats' },
  { value: KINDS.EQUIPMENT, label: 'Equipment: no seats, can be added to a class' },
  { value: KINDS.HALL, label: 'Hall: like a place, but student reps need your approval' },
]
const KIND_LABELS = { place: 'Place', equipment: 'Equipment', hall: 'Hall' }

/** The admin's own facility types, next to the four built-in ones. Each type appears on the booking pages. */
export default function FacilityTypes() {
  const { reload } = useFacilityTypes()
  return (
    <SetupList
      kind="facility-types" noun="Facility type" nameOf={t => t.name} onChanged={reload}
      intro="Every type can be booked for classes and events, and appears on the booking pages at once. Its kind can't be changed later."
      fields={[
        { name: 'name', label: 'Name', required: true, maxLength: 50, placeholder: 'e.g. Smart Board' },
        { name: 'kind', label: 'Kind', required: true, fixed: true, placeholder: 'Choose', options: KIND_OPTIONS, className: 'sm:col-span-2' },
      ]}
      columns={[
        { key: 'name', label: 'Name', className: 'font-medium' },
        { key: 'kind', label: 'Kind', render: t => KIND_LABELS[t.kind] },
      ]}
      toForm={t => ({ name: t.name, kind: t.kind })} fromForm={v => v}
      isFixed={t => t.builtIn} keyOf={t => t.key}
    />
  )
}
