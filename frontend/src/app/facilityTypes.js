import { createContext, useContext } from 'react'

/** What a facility type is (same as backend/src/constants/facilityTypes.js). */
export const KINDS = Object.freeze({ PLACE: 'place', EQUIPMENT: 'equipment', HALL: 'hall' })

/** Always there, and shown until the full list has loaded. The admin can add more. */
export const BUILT_IN_TYPES = Object.freeze([
  { key: 'room', name: 'Classroom', kind: KINDS.PLACE, builtIn: true },
  { key: 'lab', name: 'Laboratory', kind: KINDS.PLACE, builtIn: true },
  { key: 'projector', name: 'Projector', kind: KINDS.EQUIPMENT, builtIn: true },
  { key: 'hall', name: 'Seminar hall', kind: KINDS.HALL, builtIn: true },
])

export const FacilityTypesContext = createContext({ types: BUILT_IN_TYPES, loading: false, reload: () => {} })

/** { types: [{ key, name, kind, builtIn }], loading, reload() } — see FacilityTypesProvider. */
export const useFacilityTypes = () => useContext(FacilityTypesContext)

/** Everything but equipment has a number of seats. */
export const hasSeats = type => type?.kind !== KINDS.EQUIPMENT

/** A type's name; its key if the type has been deleted. */
export const typeName = (types, key) => types.find(t => t.key === key)?.name ?? key

const PLURALS = { room: 'Classrooms', lab: 'Labs', projector: 'Projectors', hall: 'Seminar Halls' }

/** A type as the menu and the type lists show it. */
export const typeLabel = type => PLURALS[type.key] ?? type.name
