import { useLocation } from 'react-router-dom'
import { useAuth } from './auth'
import { useFacilityTypes } from './facilityTypes'
import { titleAt } from './routes'

/** The current page's title: the same in the menu, the heading and the browser tab. */
export function usePageTitle() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const { types } = useFacilityTypes()
  return titleAt(pathname, user?.role, types)
}
