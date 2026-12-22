import { useState } from 'react'
import { getErrorMessage } from '../../lib/errors'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { SelectField } from '../../components/ui/Field'
import { QueryView } from '../../components/ui/States'
import { getOptions } from './api'

const LABELS = { courseCode: 'a course', facultyId: 'a faculty member', facilityName: 'a room or lab' }

/** Course, faculty and room dropdowns for one weekly period. Choices another class uses are disabled and say so. */
export default function EntryForm({ semesterId, day, periodNo, excludeId, initial, submitLabel, onSubmit, onCancel }) {
  const options = useApi(() => getOptions({ semesterId, day, periodNo, excludeId }), [semesterId, day, periodNo, excludeId])
  const [values, setValues] = useState(initial || { courseCode: '', facultyId: '', facilityName: '' })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const field = name => ({
    required: true, value: values[name], error: errors[name],
    onChange: e => setValues(v => ({ ...v, [name]: e.target.value })),
  })

  const handleSubmit = async e => {
    e.preventDefault()
    const problems = {}
    for (const [name, label] of Object.entries(LABELS)) if (!values[name]) problems[name] = `Choose ${label}.`
    setErrors(problems)
    if (Object.keys(problems).length) return
    setSaving(true)
    try {
      await onSubmit(values)
    } catch (err) {
      setErrors({ form: getErrorMessage(err, 'Could not save the class.') })
      setSaving(false)
      options.reload()
    }
  }

  return (
    <QueryView query={options} loadingMessage="Loading choices..." errorTitle="Could not load the choices">
      {({ courses, faculty, places }) => (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {errors.form && <Notice kind="error">{errors.form}</Notice>}
          <SelectField label="Course" placeholder="Choose" {...field('courseCode')} options={courses.map(c => ({ value: c.code, label: `${c.code} – ${c.name}` }))} hint={courses.length === 0 ? 'The course list is empty. The administrator adds courses.' : undefined} />
          <SelectField label="Faculty" {...field('facultyId')}>
            <option value="">Choose</option>
            {faculty.map(f => <option key={f.userId} value={f.userId} disabled={Boolean(f.usedBy)}>{f.name}{f.usedBy && ` — teaches ${f.usedBy}`}</option>)}
          </SelectField>
          <SelectField label="Room or lab" {...field('facilityName')}>
            <option value="">Choose</option>
            {places.map(p => (
              <option key={p.name} value={p.name} disabled={Boolean(p.usedBy)}>
                {p.name}{p.capacity ? ` (${p.capacity} seats)` : ''}{p.usedBy && ` — used by ${p.usedBy}`}
              </option>
            ))}
          </SelectField>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onCancel} disabled={saving}>Cancel</Button>
            <Button type="submit" loading={saving}>{submitLabel}</Button>
          </div>
        </form>
      )}
    </QueryView>
  )
}
