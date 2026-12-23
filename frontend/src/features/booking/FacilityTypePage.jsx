import { useParams } from 'react-router-dom'
import { KINDS, useFacilityTypes } from '../../app/facilityTypes'
import LoadingSpinner from '../../components/ui/LoadingSpinner'
import { EmptyState } from '../../components/ui/States'
import HallRequestPage from '../requests/HallRequestPage'
import { FacilityGridPage } from './FacilityGridPage'

/** The booking page of a facility type the admin added. Its kind decides which page that is. */
export default function FacilityTypePage() {
  const { typeKey } = useParams()
  const { types, loading } = useFacilityTypes()
  const type = types.find(t => t.key === typeKey)
  if (!type) {
    return loading
      ? <LoadingSpinner message="Loading..." />
      : <EmptyState title="This facility type doesn't exist">It may have been deleted. Choose another page from the menu.</EmptyState>
  }
  return type.kind === KINDS.HALL
    ? <HallRequestPage key={type.key} type={type} />
    : <FacilityGridPage key={type.key} type={type} />
}
