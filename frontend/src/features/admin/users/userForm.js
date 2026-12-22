import { ROLES } from '../../../constants/roles'
import { EMPTY_CLASS } from '../../timetable/classes'

const { FACULTY, STUDENT_REP } = ROLES

export const EMPTY_USER = { userId: '', password: '', role: STUDENT_REP, email: '', name: '', ...EMPTY_CLASS }

/** Problems with the name or class a role needs, by field. */
export function roleFieldErrors(values, role, programs) {
  const errors = {}
  if (role === FACULTY && !values.name.trim()) errors.name = 'Enter the name shown in timetables.'
  if (role === STUDENT_REP) {
    const program = programs.find(p => p._id === values.programId)
    if (!program) errors.programId = 'Choose a program.'
    else {
      if (!values.year) errors.year = 'Choose a year.'
      if (program.batches.length > 0 && !values.batch) errors.batch = 'Choose a batch.'
    }
  }
  return errors
}

/** The role-dependent part of the request: a name for faculty, a class for student reps. */
export function roleFields(values, role, programs) {
  if (role === FACULTY) return { name: values.name.trim() }
  if (role !== STUDENT_REP) return {}
  return { program: programs.find(p => p._id === values.programId).name, year: Number(values.year), batch: values.batch }
}
