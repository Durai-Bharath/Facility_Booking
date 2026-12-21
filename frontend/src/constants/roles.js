// Role ids exactly as the server stores them (backend/src/constants/roles.js).
export const ROLES = Object.freeze({
  ADMIN: 'admin',
  SECRETARY: 'secretary',
  FACULTY: 'faculty',
  STUDENT_REP: 'student_rep',
  STUDENT: 'student',
})

export const ALL_ROLES = Object.values(ROLES)

export const ROLE_LABELS = Object.freeze({
  admin: 'Admin',
  secretary: 'Secretary',
  faculty: 'Faculty',
  student_rep: 'Student Rep',
  student: 'Student',
})

export function roleLabel(role) {
  return ROLE_LABELS[role] || role || ''
}
