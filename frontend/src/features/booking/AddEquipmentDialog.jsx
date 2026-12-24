import { useState } from 'react'
import { useAuth } from '../../app/auth'
import { ROLES } from '../../constants/roles'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { studentRequests } from '../../lib/requests'
import { useApi } from '../../hooks/useApi'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import Dialog from '../../components/ui/Dialog'
import Notice from '../../components/ui/Notice'
import { SelectField } from '../../components/ui/Field'
import { EmptyState, QueryView } from '../../components/ui/States'
import { getOptions } from '../timetable/api'
import { createBooking } from './api'

/** Books a projector or other equipment for one date of a class. cls is a class from GET /my-day. */
export default function AddEquipmentDialog({ cls, date, title, onClose, onChanged }) {
  const { user } = useAuth()
  const toast = useToast()
  const { periodNo, courseCode, bookedBy: facultyId } = cls
  const options = useApi(() => getOptions({ date, periodNo }), [date, periodNo])
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async e => {
    e.preventDefault()
    if (!name) return setError('Choose one.')
    setSaving(true)
    try {
      await createBooking({ date, periodNo, facilityName: name, ...(user.role === ROLES.STUDENT_REP && { courseCode, facultyId }) })
      toast.success(`${name} added to ${courseCode} on ${formatDate(date)}, period ${periodNo}.`)
      onClose()
    } catch (err) {
      setError(getErrorMessage(err, 'Could not book it.'))
      setSaving(false)
      options.reload()
    }
    return onChanged()
  }

  return (
    <Dialog title={`${title} to ${courseCode}`} description={`${cls.facilityName} · ${formatDate(date)}, period ${periodNo}. For this date only.`} onClose={onClose}>
      <QueryView
        query={options} loadingMessage="Loading what is free..." errorTitle="Could not load what is free" isEmpty={o => o.equipment.length === 0}
        empty={<EmptyState title="There is no equipment to book">The administrator adds it.</EmptyState>}
      >
        {({ equipment }) => (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {equipment.every(e => e.usedBy || e.closed) && <Notice kind="warning">Everything is in use in this period.</Notice>}
            <SelectField label="Equipment" required value={name} error={error} onChange={e => { setName(e.target.value); setError('') }}>
              <option value="">Choose</option>
              {equipment.map(e => (
                <option key={e.name} value={e.name} disabled={Boolean(e.usedBy || e.closed)}>
                  {`${e.name} (${e.typeName})${e.closed ? ` — closed: ${e.closed}` : e.usedBy ? ` — used by ${e.usedBy}` : e.pending ? ` — ${studentRequests(e.pending)}` : ''}`}
                </option>
              ))}
            </SelectField>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>Add</Button>
            </div>
          </form>
        )}
      </QueryView>
    </Dialog>
  )
}
