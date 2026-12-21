/** User roles and the role-based permission map agreed in docs/DECISIONS.md. */
const ROLES = Object.freeze({
  ADMIN: 'admin',
  SECRETARY: 'secretary',
  FACULTY: 'faculty',
  STUDENT_REP: 'student_rep',
  STUDENT: 'student',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));
const { ADMIN, SECRETARY, FACULTY, STUDENT_REP } = ROLES;

/** Which roles may do what. Anything admin-only uses `manage`. */
const PERMISSIONS = Object.freeze({
  // See which facilities are taken (and by whom) for a slot or date
  viewAvailability: [ADMIN, SECRETARY, FACULTY, STUDENT_REP],
  // Book rooms/labs/projectors on the date-based (facility-wise) page
  bookByDate: [SECRETARY, FACULTY, STUDENT_REP],
  // Book or free on the "today's periods" page
  bookTodayPeriods: [FACULTY, STUDENT_REP],
  requestHall: [SECRETARY, FACULTY, STUDENT_REP],
  requestAuditorium: [SECRETARY, FACULTY],
  // View hall/auditorium requests and booking history (non-admins: their own only)
  viewRequestsAndHistory: [ADMIN, SECRETARY, FACULTY, STUDENT_REP],
  manage: [ADMIN],
});

module.exports = { ROLES, ALL_ROLES, PERMISSIONS };
