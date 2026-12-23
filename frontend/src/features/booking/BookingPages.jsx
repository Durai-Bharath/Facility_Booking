import { Fragment } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../app/auth'
import { typeLabel, useFacilityTypes } from '../../app/facilityTypes'
import { ROLES } from '../../constants/roles'
import FilterChips from '../../components/ui/FilterChips'
import LoadingSpinner from '../../components/ui/LoadingSpinner'
import { EmptyState } from '../../components/ui/States'
import EventBookingPage from '../requests/EventBookingPage'
import FacilityGridPage from './FacilityGridPage'

/** Book any facility for a class, by period. */
export const AcademicBookingPage = () => <TypedPage base="/book" render={props => <FacilityGridPage {...props} />} />
/** Book or request any facility for an event, for a time range. */
export const EventPage = () => <TypedPage base="/events" render={props => <EventBookingPage {...props} />} />

/**
 * A page for the facility type in the address; without one, the first type. Faculty choose the type in the
 * menu, everyone else on the page. The chosen date (?date=) is kept when the type changes.
 */
function TypedPage({ base, render }) {
  const { typeKey } = useParams()
  const { user } = useAuth()
  const { types, loading } = useFacilityTypes()
  const navigate = useNavigate()
  const { search } = useLocation()
  const type = typeKey ? types.find(t => t.key === typeKey) : types[0]
  if (!type) {
    return loading
      ? <LoadingSpinner message="Loading..." />
      : <EmptyState title="This facility type doesn't exist">It may have been deleted. Choose another from the menu.</EmptyState>
  }
  const picker = user.role !== ROLES.FACULTY && (
    <FilterChips
      label="Facility type" value={type.key} options={types.map(t => ({ value: t.key, label: typeLabel(t) }))}
      onChange={key => navigate(`${base}/${key}${search}`)}
    />
  )
  return <Fragment key={type.key}>{render({ type, picker })}</Fragment>
}
