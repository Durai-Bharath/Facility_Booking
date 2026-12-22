import { ALL_ROLES, ROLES } from '../../../constants/roles'

export const CSV_COLUMNS = ['userId', 'password', 'role', 'email', 'name', 'program', 'year', 'batch']

/**
 * Parse lines with the CSV_COLUMNS for bulk registration. The last four may be left out where a role
 * doesn't need them: faculty need a name, student reps a program, year and (if it has any) batch.
 * A first line starting with "userId" is a header. Returns the valid users and a message per invalid
 * line. The server checks everything again, including that the class exists.
 */
export function parseUsersCsv(text) {
  const users = []
  const errors = []
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line || (i === 0 && line.toLowerCase().startsWith('userid'))) return
    const parts = line.split(',').map(s => s.trim())
    const user = Object.fromEntries(CSV_COLUMNS.map((column, c) => [column, parts[c] ?? '']))
    const problem = problemWith(user, parts)
    if (problem) errors.push(`Line ${i + 1}: ${problem}`)
    else users.push(Object.fromEntries(Object.entries(user).filter(([, value]) => value !== '')))
  })
  return { users, errors }
}

function problemWith(user, parts) {
  if (parts.length < 4) return 'needs at least userId, password, role and email'
  if (parts.length > CSV_COLUMNS.length) return `has more than ${CSV_COLUMNS.length} columns`
  if (!ALL_ROLES.includes(user.role)) return `invalid role "${user.role}"`
  if (user.role === ROLES.FACULTY && !user.name) return 'a faculty member needs a name'
  if (user.role === ROLES.STUDENT_REP && !(user.program && user.year)) return 'a student rep needs a program and a year'
  return null
}
