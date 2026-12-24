import { useState } from 'react'
import { KINDS } from '../../app/facilityTypes'
import { getErrorMessage } from '../../lib/errors'
import { studentRequests } from '../../lib/requests'
import { useApi } from '../../hooks/useApi'
import Button from '../../components/ui/Button'
import Notice from '../../components/ui/Notice'
import { SelectField } from '../../components/ui/Field'
import { QueryView } from '../../components/ui/States'
import { getOptions } from './api'

const EMPTY = { courseCode: '', facultyId: '', facilityName: '', equipment: [] }

const isHall = facility => facility?.kind === KINDS.HALL

/** Facilities by type: [[typeName, facilities]]. */
function byType(facilities) {
  const groups = new Map()
  for (const f of facilities) groups.set(f.typeName, [...(groups.get(f.typeName) || []), f])
  return [...groups]
}

/** "R1 (60 seats) — used by ME CSE · Year 1", "R2 — closed: AC repair", "Hall A — needs approval, 2 student requests" */
function facilityLabel(f, note) {
  const notes = [(f.closed && `closed: ${f.closed}`) || (f.usedBy ? `used by ${f.usedBy}` : note), f.pending > 0 && studentRequests(f.pending)].filter(Boolean).join(', ')
  return `${f.name}${f.capacity ? ` (${f.capacity} seats)` : ''}${notes && ` — ${notes}`}`
}

function problemsWith(values, { places, faculty }, placeOptional) {
  const problems = {}
  if (!values.courseCode) problems.courseCode = 'Choose a course.'
  if (!values.facultyId) problems.facultyId = 'Choose a faculty member.'
  else if (values.facilityName && faculty.find(f => f.userId === values.facultyId)?.usedBy) problems.facultyId = 'This faculty member is busy in this period.'
  if (!values.facilityName && !(placeOptional && values.equipment.length > 0)) problems.facilityName = 'Choose a facility.'
  else if (places.find(p => p.name === values.facilityName)?.usedBy) problems.facilityName = 'This facility is already used in this period.'
  return problems
}

/**
 * Course, faculty, facility and equipment dropdowns for one period. slot is what getOptions() takes: a weekly
 * period, or one on a date. Choices in use are disabled and say by whom.
 *   initial        the class being changed, if any
 *   hallByRequest  set for student reps: choosing a hall sends the admin a request instead of reserving it
 *   placeOptional  equipment alone is enough (an extra projector for a class that is already there)
 * onSubmit receives the values and { byRequest }.
 */
export default function EntryForm({ slot, initial, hallByRequest = false, placeOptional = false, submitLabel, onSubmit, onCancel }) {
  const { semesterId, day, date, periodNo, excludeId } = slot
  const options = useApi(() => getOptions({ semesterId, day, date, periodNo, excludeId }), [semesterId, day, date, periodNo, excludeId])
  const [values, setValues] = useState(initial || EMPTY)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const field = name => ({
    value: values[name], error: errors[name],
    onChange: e => setValues(v => ({ ...v, [name]: e.target.value })),
  })
  const mayPick = p => !p.usedBy && !p.closed
  const needsApproval = p => hallByRequest && isHall(p) && p.name !== initial?.facilityName

  return (
    <QueryView query={options} loadingMessage="Loading choices..." errorTitle="Could not load the choices">
      {lists => {
        const { courses, faculty, places, equipment } = lists
        const byRequest = needsApproval(places.find(p => p.name === values.facilityName))
        const handleSubmit = async e => {
          e.preventDefault()
          const problems = problemsWith(values, lists, placeOptional)
          setErrors(problems)
          if (Object.keys(problems).length) return
          setSaving(true)
          try {
            await onSubmit({ ...values, equipment: byRequest ? [] : values.equipment }, { byRequest })
          } catch (err) {
            setErrors({ form: getErrorMessage(err, 'Could not save.') })
            setSaving(false)
            options.reload()
          }
        }
        return (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {errors.form && <Notice kind="error">{errors.form}</Notice>}
            <SelectField label="Course" required placeholder="Choose" {...field('courseCode')} options={courses.map(c => ({ value: c.code, label: `${c.code} – ${c.name}` }))} hint={courses.length === 0 ? 'The course list is empty. The administrator adds courses.' : undefined} />
            <SelectField label="Faculty" required {...field('facultyId')}>
              <option value="">Choose</option>
              {faculty.map(f => <option key={f.userId} value={f.userId} disabled={Boolean(f.usedBy) && !placeOptional}>{f.name}{f.usedBy && ` — ${placeOptional ? f.usedBy : `teaches ${f.usedBy}`}`}</option>)}
            </SelectField>
            <SelectField label="Facility" required={!placeOptional} {...field('facilityName')}>
              <option value="">{placeOptional ? 'None, only equipment' : 'Choose'}</option>
              {byType(places).map(([typeName, list]) => (
                <optgroup key={typeName} label={typeName}>
                  {list.map(p => <option key={p.name} value={p.name} disabled={!mayPick(p)}>{facilityLabel(p, needsApproval(p) && 'needs approval')}</option>)}
                </optgroup>
              ))}
            </SelectField>
            {byRequest
              ? (
                <Notice>
                  A hall needs the administrator&apos;s approval.{' '}
                  {initial
                    ? `Your class stays in ${initial.facilityName} until they accept; then it moves to ${values.facilityName} every week and keeps its equipment.`
                    : 'It is reserved for your class once they accept. Equipment can be added after that.'}
                </Notice>
              )
              : byType(equipment).map(([typeName, list]) => (
                <EquipmentField key={typeName} label={typeName} list={list} chosen={values.equipment} onChange={names => setValues(v => ({ ...v, equipment: names }))} />
              ))}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={onCancel} disabled={saving}>Cancel</Button>
              <Button type="submit" loading={saving}>{byRequest ? 'Send request' : submitLabel}</Button>
            </div>
          </form>
        )
      }}
    </QueryView>
  )
}

/** At most one piece of equipment of a type, next to the facility. */
function EquipmentField({ label, list, chosen, onChange }) {
  const names = list.map(f => f.name)
  const value = chosen.find(n => names.includes(n)) || ''
  return (
    <SelectField label={`${label} (optional)`} value={value} onChange={e => onChange([...chosen.filter(n => !names.includes(n)), e.target.value].filter(Boolean))}>
      <option value="">None</option>
      {list.map(f => <option key={f.name} value={f.name} disabled={Boolean(f.usedBy || f.closed)}>{facilityLabel(f)}</option>)}
    </SelectField>
  )
}
