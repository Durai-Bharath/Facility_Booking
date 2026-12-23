import { useMemo } from 'react'
import { useApi } from '../hooks/useApi'
import { getFacilityTypes } from '../features/booking/api'
import { BUILT_IN_TYPES, FacilityTypesContext } from './facilityTypes'

/** Loads the facility types once per sign-in for the menu, the booking pages and the admin pages. */
export default function FacilityTypesProvider({ children }) {
  const { data, loading, reload } = useApi(getFacilityTypes, [])
  // If the list can't be loaded, the built-in types keep working.
  const value = useMemo(() => ({ types: data ?? BUILT_IN_TYPES, loading, reload }), [data, loading, reload])
  return <FacilityTypesContext.Provider value={value}>{children}</FacilityTypesContext.Provider>
}
