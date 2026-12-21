import { ALL_ROLES } from '../../../constants/roles'

/**
 * Parse "userId,password,role,email" lines for bulk registration. A first line starting with
 * "userId" is treated as a header. Returns the valid users and a message per invalid line.
 * The server validates everything again.
 */
export function parseUsersCsv(text) {
  const users = []
  const errors = []
  const lines = String(text).split(/\r?\n/)
  lines.forEach((raw, i) => {
    const line = raw.trim()
    if (!line) return
    if (i === 0 && line.toLowerCase().startsWith('userid')) return
    const parts = line.split(',').map(s => s.trim())
    if (parts.length < 4) {
      errors.push(`Line ${i + 1}: needs 4 columns (userId,password,role,email)`)
      return
    }
    const [userId, password, role, email] = parts
    if (!ALL_ROLES.includes(role)) {
      errors.push(`Line ${i + 1}: invalid role "${role}"`)
      return
    }
    users.push({ userId, password, role, email })
  })
  return { users, errors }
}
