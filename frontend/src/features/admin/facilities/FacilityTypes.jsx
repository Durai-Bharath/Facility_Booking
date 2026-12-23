import { KINDS, useFacilityTypes } from '../../../app/facilityTypes'
import SetupList from '../academic/SetupList'

const KIND_OPTIONS = [
  { value: KINDS.PLACE, label: 'Place: booked by period, has seats, usable in timetables' },
  { value: KINDS.EQUIPMENT, label: 'Equipment: booked by period, no seats' },
  { value: KINDS.HALL, label: 'Hall: booked for a time range, by request for CSEA and reps' },
]
const KIND_LABELS = { place: 'Place', equipment: 'Equipment', hall: 'Hall' }

/** The admin's own facility types, next to the four built-in ones. Each type has its page in the menu. */
export default function FacilityTypes() {
  const { reload } = useFacilityTypes()
  return (
    <SetupList
      kind="facility-types" noun="Facility type" nameOf={t => t.name} onChanged={reload}
      intro="Each type gets its own page in everyone's menu. How it is booked can't be changed later."
      fields={[
        { name: 'name', label: 'Name', required: true, maxLength: 50, placeholder: 'e.g. Smart Board' },
        { name: 'kind', label: 'How it is booked', required: true, fixed: true, placeholder: 'Choose', options: KIND_OPTIONS, className: 'sm:col-span-2' },
      ]}
      columns={[
        { key: 'name', label: 'Name', className: 'font-medium' },
        { key: 'kind', label: 'How it is booked', render: t => KIND_LABELS[t.kind] },
      ]}
      toForm={t => ({ name: t.name, kind: t.kind })} fromForm={v => v}
      isFixed={t => t.builtIn} keyOf={t => t.key}
    />
  )
}
