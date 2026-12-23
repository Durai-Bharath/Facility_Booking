/** User roles and the role-based permission map agreed in docs/DECISIONS.md. */
const ROLES = Object.freeze({
  ADMIN: 'admin',
  CSEA: 'csea',
  FACULTY: 'faculty',
  STUDENT_REP: 'student_rep',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));

const { ADMIN, CSEA, FACULTY, STUDENT_REP } = ROLES;

/** Which roles may do what. Anything admin-only uses `manage`. */
const PERMISSIONS = Object.freeze({
  // See which facilities are taken (and by whom) on a date
  viewAvailability: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  // Book rooms, labs, projectors and other facilities booked by period
  book: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  // Release a booking: the booker's own, or any for an admin (services/booking.js)
  releaseBooking: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  // The signed-in user's own classes and bookings on a date
  viewMyDay: [FACULTY, STUDENT_REP],
  // Halls: admins and faculty book directly; CSEA and student reps send a request for an admin to decide
  requestHall: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  // View hall requests and booking history (non-admins: their own only)
  viewRequestsAndHistory: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  // Build class timetables (student reps: their own class only)
  editTimetable: [ADMIN, STUDENT_REP],
  // Free or restore one date of a class (faculty: classes they teach; reps: their own class)
  freeClass: [ADMIN, FACULTY, STUDENT_REP],
  manage: [ADMIN],
});

module.exports = { ROLES, ALL_ROLES, PERMISSIONS };
