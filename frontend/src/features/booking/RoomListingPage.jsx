import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import Dialog from '../../components/ui/Dialog'
import Notice from '../../components/ui/Notice'
import PageHeader from '../../components/layout/PageHeader'
import { SelectField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { bookRoomOrLab, getLabAvailability, getMyCourses, getRoomAvailability } from './api'
import { periodDescription, usePeriodParam } from './usePeriodParam'
import { FacilityPicker, NoPeriodSelected } from './components'

const courseKey = c => `${c.facultyId}|${c.courseCode}`
const BACK = { to: '/booking', label: "Today's Periods" }

/** Book a room or lab for one of this week's periods, for one of the user's courses. */
export default function RoomListingPage() {
  const period = usePeriodParam()
  const periodId = period?.periodId

  const query = useApi(async () => {
    if (!periodId) return null
    const [rooms, labs, courses] = await Promise.all([
      getRoomAvailability(periodId), getLabAvailability(periodId), getMyCourses(),
    ])
    return { rooms, labs, courses }
  }, [periodId])

  const [target, setTarget] = useState(null) // { kind: 'room' | 'lab', name }

  if (!period) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader back={BACK} />
        <NoPeriodSelected />
      </div>
    )
  }

  const asItems = (list, kind) => list.map(f => ({ key: `${kind}-${f.name}`, name: f.name, kind, free: f.free }))

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader back={BACK} description={periodDescription(period)} />
      <QueryView query={query} loadingMessage="Loading facilities..." errorTitle="Could not load rooms and labs">
        {({ rooms, labs, courses }) => (
          <>
            {rooms.length + labs.length === 0 && <EmptyState title="No rooms or labs can be booked">Ask the administrator to add bookable rooms or labs.</EmptyState>}
            {rooms.length > 0 && <FacilityPicker title="Rooms" items={asItems(rooms, 'room')} onBook={i => setTarget({ kind: 'room', name: i.name })} />}
            {labs.length > 0 && <FacilityPicker title="Labs" items={asItems(labs, 'lab')} onBook={i => setTarget({ kind: 'lab', name: i.name })} />}
            {target && (
              <CourseDialog
                target={target}
                courses={courses}
                periodId={periodId}
                onCancel={() => setTarget(null)}
                onFailed={() => { setTarget(null); query.reload() }}
              />
            )}
          </>
        )}
      </QueryView>
    </div>
  )
}

function CourseDialog({ target, courses, periodId, onCancel, onFailed }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [selected, setSelected] = useState(courses.length === 1 ? courseKey(courses[0]) : '')
  const [saving, setSaving] = useState(false)
  const label = target.kind === 'room' ? 'Room' : 'Lab'

  const handleSubmit = async e => {
    e.preventDefault()
    const course = courses.find(c => courseKey(c) === selected)
    if (!course) return
    setSaving(true)
    try {
      await bookRoomOrLab(target.kind, { periodId, name: target.name, course })
      toast.success(`${label} ${target.name} booked.`)
      navigate('/booking')
    } catch (err) {
      toast.error(getErrorMessage(err, 'Booking failed.'))
      setSaving(false)
      onFailed()
    }
  }

  return (
    <Dialog title={`Book ${label} ${target.name}`} description="The booking is shown to everyone taking the course you choose." onClose={onCancel}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {courses.length === 0
          ? <Notice kind="warning">You have no enrolled courses, so you cannot book. Ask the administrator to enroll you.</Notice>
          : (
            <SelectField
              label="Course" required value={selected} onChange={e => setSelected(e.target.value)}
              placeholder="Select a course"
              options={courses.map(c => ({ value: courseKey(c), label: `${c.courseCode} – ${c.courseName} (${c.staffName})` }))}
            />
          )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={!selected} loading={saving}>Confirm booking</Button>
        </div>
      </form>
    </Dialog>
  )
}
