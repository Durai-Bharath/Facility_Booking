import { ROLES } from '../../../constants/roles'
import { EMPTY_CLASS } from '../../timetable/classes'

const { STUDENT_REP } = ROLES

export const EMPTY_USER = { userId: '', password: '', role: STUDENT_REP, email: '', name: '', ...EMPTY_CLASS }

/** Problems with the name, which everyone needs, or the class of a student rep, by field. */
export function roleFieldErrors(values, role, programs) {
  const errors = {}
  if (!values.name.trim()) errors.name = 'Enter the name.'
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

/** The name, and the class of a student rep, as request fields. */
export function roleFields(values, role, programs) {
  const name = values.name.trim()
  if (role !== STUDENT_REP) return { name }
  return { name, program: programs.find(p => p._id === values.programId).name, year: Number(values.year), batch: values.batch }
}
