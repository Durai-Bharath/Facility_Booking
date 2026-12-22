// Role ids exactly as the server stores them (backend/src/constants/roles.js).
export const ROLES = Object.freeze({
  ADMIN: 'admin',
  CSEA: 'csea',
  FACULTY: 'faculty',
  STUDENT_REP: 'student_rep',
})

export const ALL_ROLES = Object.values(ROLES)

export const ROLE_LABELS = Object.freeze({
  admin: 'Admin',
  csea: 'CSEA',
  faculty: 'Faculty',
  student_rep: 'Student Rep',
})

export function roleLabel(role) {
  return ROLE_LABELS[role] || role || ''
}
