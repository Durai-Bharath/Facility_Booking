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
  // Book rooms, labs and projectors
  book: [CSEA, FACULTY, STUDENT_REP],
  // Release a booking: the booker's own, or any for an admin (services/booking.js)
  releaseBooking: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  // The periods of a date: your own classes and bookings; admins and CSEA may choose a class instead
  viewMyDay: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  viewClassDay: [ADMIN, CSEA],
  // Halls: faculty book directly; CSEA and student reps send a request for the admin to decide
  requestHall: [CSEA, FACULTY, STUDENT_REP],
  // View hall requests and booking history (non-admins: their own only)
  viewRequestsAndHistory: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  // Build class timetables (student reps: their own class only)
  editTimetable: [ADMIN, STUDENT_REP],
  // Free or restore one date of a class (faculty: classes they teach; reps: their own class)
  freeClass: [ADMIN, FACULTY, STUDENT_REP],
  manage: [ADMIN],
});

module.exports = { ROLES, ALL_ROLES, PERMISSIONS };
