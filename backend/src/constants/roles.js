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
  // See which facilities are taken (and by whom) on a date. Student reps see it per period, in their timetable
  viewAvailability: [ADMIN, CSEA, FACULTY],
  // Book any facility for a class, by period (student reps: halls need a request)
  book: [ADMIN, FACULTY, STUDENT_REP],
  // Release a booking: one's own, or any for an admin (services/booking.js)
  releaseBooking: [ADMIN, FACULTY, STUDENT_REP],
  // The signed-in user's own classes and bookings on a date
  viewMyDay: [FACULTY, STUDENT_REP],
  // Any facility for an event: admins and faculty book directly; CSEA sends a request for an admin to decide
  bookEvent: [ADMIN, CSEA, FACULTY],
  // Ask for a hall for one's own class
  requestClassHall: [STUDENT_REP],
  // View and withdraw requests and event bookings, and view booking history (non-admins: their own only)
  viewRequestsAndHistory: [ADMIN, CSEA, FACULTY, STUDENT_REP],
  // Build class timetables (student reps: their own class only)
  editTimetable: [ADMIN, STUDENT_REP],
  // What is free in a period: courses, faculty, facilities and equipment, for the forms that reserve them
  viewChoices: [ADMIN, FACULTY, STUDENT_REP],
  // Free or restore one date of a class (faculty: classes they teach; reps: their own class)
  freeClass: [ADMIN, FACULTY, STUDENT_REP],
  manage: [ADMIN],
});

module.exports = { ROLES, ALL_ROLES, PERMISSIONS };
