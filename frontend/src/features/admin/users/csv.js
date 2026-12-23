import { ALL_ROLES, ROLES } from '../../../constants/roles'

export const CSV_COLUMNS = ['userId', 'password', 'role', 'email', 'name', 'program', 'year', 'batch']

/**
 * Parse lines with the CSV_COLUMNS for bulk registration. The last three are only for
 * student reps, who need a program, a year and (if the program has any) a batch.
 * A first line starting with "userId" is a header. Returns the valid rows and a message per invalid
 * line. The server checks everything again, including that the class exists.
 */
export function parseUsersCsv(text) {
  const rows = []
  const errors = []
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim()
    if (!line || (i === 0 && line.toLowerCase().startsWith('userid'))) return
    const parts = line.split(',').map(s => s.trim())
    const user = Object.fromEntries(CSV_COLUMNS.map((column, c) => [column, parts[c] ?? '']))
    const problem = problemWith(user, parts)
    if (problem) errors.push(`Line ${i + 1}: ${problem}`)
    else rows.push(Object.fromEntries(Object.entries(user).filter(([, value]) => value !== '')))
  })
  return { rows, errors }
}

function problemWith(user, parts) {
  if (parts.length < 4) return 'needs at least userId, password, role, email and name'
  if (parts.length > CSV_COLUMNS.length) return `has more than ${CSV_COLUMNS.length} columns`
  if (!ALL_ROLES.includes(user.role)) return `invalid role "${user.role}"`
  if (!user.name) return 'needs a name'
  if (user.role === ROLES.STUDENT_REP && !(user.program && user.year)) return 'a student rep needs a program and a year'
  return null
}
