import { createContext, useContext } from 'react'

/** How facilities of a type are booked (same as backend/src/constants/facilityTypes.js). */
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

export const hallTypeKeys = types => types.filter(t => t.kind === KINDS.HALL).map(t => t.key)
