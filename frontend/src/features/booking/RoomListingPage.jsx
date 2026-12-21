import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/layout/PageHeader'
import { EmptyState, QueryView } from '../../components/ui/States'
import { bookRoomOrLab, getLabAvailability, getMyCourses, getRoomAvailability } from './api'
import { usePeriodParam } from './usePeriodParam'
import { FacilityCard, NoPeriodSelected } from './components'

const courseKey = c => `${c.facultyId}|${c.courseCode}`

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
        <PageHeader title="Book a Room or Lab" />
        <NoPeriodSelected />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Book a Room or Lab"
        description={`${period.dayName}, period ${period.periodNo} (${period.startTime}–${period.endTime})`}
      />
      <QueryView query={query} loadingMessage="Loading facilities..." errorTitle="Could not load rooms and labs">
        {({ rooms, labs, courses }) => (
          <>
            {rooms.length + labs.length === 0
              ? <EmptyState title="No rooms or labs can be booked">Ask the administrator to add bookable rooms or labs.</EmptyState>
              : (
                <ul className="flex flex-wrap justify-center gap-4">
                  {rooms.map(r => <FacilityCard key={`room-${r.name}`} name={r.name} label="Room" free={r.free} onBook={() => setTarget({ kind: 'room', name: r.name })} />)}
                  {labs.map(l => <FacilityCard key={`lab-${l.name}`} name={l.name} label="Lab" free={l.free} onBook={() => setTarget({ kind: 'lab', name: l.name })} />)}
                </ul>
              )}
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
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 px-4" onKeyDown={e => e.key === 'Escape' && onCancel()}>
      <form onSubmit={handleSubmit} role="dialog" aria-modal="true" aria-labelledby="course-dialog-title" className="flex w-full max-w-sm flex-col gap-4 rounded-xl bg-white p-6 shadow-xl">
        <h2 id="course-dialog-title" className="text-center text-lg font-bold text-primary">Book {label} {target.name}</h2>
        {courses.length === 0 ? (
          <p className="text-sm text-slate-600">You have no enrolled courses, so you cannot book. Ask the administrator to enroll you.</p>
        ) : (
          <div className="flex flex-col gap-1">
            <label htmlFor="course-select" className="text-sm font-semibold text-slate-700">Course <span aria-hidden="true" className="text-red-600">*</span></label>
            <select
              id="course-select" required autoFocus value={selected} onChange={e => setSelected(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            >
              <option value="">Select a course</option>
              {courses.map(c => (
                <option key={courseKey(c)} value={courseKey(c)}>{c.courseCode} – {c.courseName} ({c.staffName})</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex gap-3">
          <Button type="submit" className="flex-1" disabled={!selected} loading={saving}>Confirm</Button>
          <Button variant="secondary" className="flex-1" onClick={onCancel} disabled={saving}>Cancel</Button>
        </div>
      </form>
    </div>
  )
}
