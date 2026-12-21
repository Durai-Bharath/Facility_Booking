import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { bookProjector, getBookedProjectors, getProjectors } from './api'
import { periodDescription, usePeriodParam } from './usePeriodParam'
import { FacilityPicker, NoPeriodSelected } from './components'

const BACK = { to: '/booking', label: "Today's Periods" }

const normalise = name => name.trim().toLowerCase()

/** Add a projector to one of this week's periods. */
export default function ProjectorListingPage() {
  const period = usePeriodParam()
  const periodId = period?.periodId
  const navigate = useNavigate()
  const toast = useToast()
  const [booking, setBooking] = useState(null)

  const query = useApi(async () => {
    if (!periodId) return null
    const [all, booked] = await Promise.all([getProjectors(), getBookedProjectors(periodId)])
    const taken = new Set(booked.map(p => normalise(p.name)))
    return all.map(p => ({ name: p.name, free: !taken.has(normalise(p.name)) }))
  }, [periodId])

  if (!period) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader back={BACK} />
        <NoPeriodSelected />
      </div>
    )
  }

  const handleBook = async name => {
    setBooking(name)
    try {
      await bookProjector(periodId, name.trim())
      toast.success(`Projector ${name} booked.`)
      navigate('/booking')
    } catch (err) {
      toast.error(getErrorMessage(err, 'Booking failed.'))
      setBooking(null)
      query.reload()
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back={BACK} description={periodDescription(period)} />
      <QueryView
        query={query}
        loadingMessage="Loading projectors..."
        errorTitle="Could not load projectors"
        isEmpty={list => list.length === 0}
        empty={<EmptyState title="No projectors can be booked">Ask the administrator to add bookable projectors.</EmptyState>}
      >
        {projectors => (
          <FacilityPicker
            title="Projectors"
            items={projectors.map(p => ({ key: p.name, name: p.name, kind: 'projector', free: p.free }))}
            busyKey={booking}
            onBook={item => handleBook(item.name)}
          />
        )}
      </QueryView>
    </div>
  )
}
