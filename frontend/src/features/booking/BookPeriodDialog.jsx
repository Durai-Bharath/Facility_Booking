import { useState } from 'react'
import { PERIOD_TIMES } from '../../constants/periods'
import { formatDate } from '../../lib/campusTime'
import { getErrorMessage } from '../../lib/errors'
import { studentRequests } from '../../lib/requests'
import { useToast } from '../../components/ui/feedback'
import Button from '../../components/ui/Button'
import Dialog from '../../components/ui/Dialog'
import Notice from '../../components/ui/Notice'
import { SelectField } from '../../components/ui/Field'
import ClassPicker from '../timetable/ClassPicker'
import { EMPTY_CLASS, classKeyOf } from '../timetable/classes'
import { createBooking } from './api'

/** A class is either left out or complete. */
function problemsWith({ programId, year, batch }, programs) {
  const program = programs.find(p => p._id === programId)
  if (!program) return {}
  return {
    ...(!year && { year: 'Choose a year.' }),
    ...(program.batches.length > 0 && !batch && { batch: 'Choose a batch.' }),
  }
}

/** Books a facility for one period. The course and the class it is for are optional. */
export default function BookPeriodDialog({ facility, date, periodNo, pending, courses, programs, onClose, onChanged }) {
  const toast = useToast()
  const [courseCode, setCourseCode] = useState('')
  const [cls, setCls] = useState(EMPTY_CLASS)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const { start, end } = PERIOD_TIMES[periodNo - 1]

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = problemsWith(cls, programs)
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await createBooking({
        date, periodNo, facilityName: facility.name,
        ...(courseCode && { courseCode }),
        ...(cls.programId && { classKey: classKeyOf(cls) }),
      })
      toast.success(`${facility.name} booked for ${formatDate(date)}, period ${periodNo}.`)
      onClose()
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Booking failed.') })
      setSaving(false)
    }
    onChanged()
  }

  return (
    <Dialog size="lg" title={`Book ${facility.name}`} description={`${formatDate(date)}, period ${periodNo} (${start}–${end})`} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <Notice kind="error">{errors.form}</Notice>}
        {pending > 0 && <Notice kind="warning">{studentRequests(pending)} for this time {pending === 1 ? 'is' : 'are'} waiting for the administrator. Your booking goes first and rejects {pending === 1 ? 'it' : 'them'}.</Notice>}
        <p className="text-sm text-slate-600">Say what it is for, or leave everything empty. If you choose a class, its student reps see the booking.</p>
        <SelectField
          label="Course (optional)" placeholder="None" value={courseCode} onChange={e => setCourseCode(e.target.value)}
          options={courses.map(c => ({ value: c.code, label: `${c.code} – ${c.name}` }))}
        />
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-800">Class (optional)</legend>
          <ClassPicker programs={programs} value={cls} onChange={setCls} errors={errors} optional />
        </fieldset>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" loading={saving}>Book</Button>
        </div>
      </form>
    </Dialog>
  )
}
