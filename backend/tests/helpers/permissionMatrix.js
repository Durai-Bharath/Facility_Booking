/**
 * Every API endpoint and the roles allowed to call it (docs/DECISIONS.md). Used by the role-matrix
 * test, and by the route inventory test, which fails when an endpoint is missing from this list.
 */
const A = 'admin';
const C = 'csea';
const F = 'faculty';
const R = 'student_rep';
export const ALL = [A, C, F, R];
const FAKE_ID = '0123456789abcdef01234567';

// [method, path, roles allowed]
export const MATRIX = [
  ['post', '/api/register', [A]],
  ['post', '/api/register/bulk', [A]],
  ['get', '/api/users', [A]],
  ['get', '/api/users/someone-else', [A]],
  ['delete', '/api/users/ghost', [A]],
  ['post', '/api/users/bulk-delete', [A]],
  ['post', '/api/users/ghost/password', [A]],
  ['post', '/api/account/password', ALL],
  ['put', '/api/users/ghost', [A]],
  ['get', '/api/programs', ALL],
  ['post', '/api/programs', [A]],
  ['put', `/api/programs/${FAKE_ID}`, [A]],
  ['delete', `/api/programs/${FAKE_ID}`, [A]],
  ['get', '/api/courses', ALL],
  ['post', '/api/courses', [A]],
  ['post', '/api/courses/bulk', [A]],
  ['put', `/api/courses/${FAKE_ID}`, [A]],
  ['delete', `/api/courses/${FAKE_ID}`, [A]],
  ['get', '/api/semesters', ALL],
  ['post', '/api/semesters', [A]],
  ['put', `/api/semesters/${FAKE_ID}`, [A]],
  ['delete', `/api/semesters/${FAKE_ID}`, [A]],
  ['get', `/api/timetable?semesterId=${FAKE_ID}`, [A, R]],
  ['get', `/api/timetable/options?semesterId=${FAKE_ID}&day=1&periodNo=1`, [A, R]],
  ['post', '/api/timetable/entries', [A, R]],
  ['put', `/api/timetable/entries/${FAKE_ID}`, [A, R]],
  ['delete', `/api/timetable/entries/${FAKE_ID}`, [A, R]],
  ['get', `/api/timetable/entries/${FAKE_ID}/dates`, [A, R]],
  ['post', `/api/timetable/entries/${FAKE_ID}/free`, [A, F, R]],
  ['post', `/api/timetable/entries/${FAKE_ID}/restore`, [A, F, R]],
  ['get', '/api/booking-history', ALL],
  ['post', '/api/bookings', ALL],
  ['delete', `/api/bookings/${FAKE_ID}`, ALL],
  ['get', '/api/my-day?date=2026-12-22', [F, R]],
  ['get', '/api/allFacilities', ALL],
  ['get', '/api/Facilities', [A]],
  ['post', '/api/facilities', [A]],
  ['put', `/api/facilities/${FAKE_ID}`, [A]],
  ['delete', `/api/facilities/${FAKE_ID}`, [A]],
  ['get', '/api/facility-types', ALL],
  ['post', '/api/facility-types', [A]],
  ['put', `/api/facility-types/${FAKE_ID}`, [A]],
  ['delete', `/api/facility-types/${FAKE_ID}`, [A]],
  ['post', '/api/hall-request', ALL],
  ['get', '/api/hall-requests', ALL],
  ['get', '/api/hall-requests/filter', ALL],
  ['get', '/api/hall-requests/slots?hallName=H1&date=2026-12-22', ALL],
  ['post', `/api/hall-requests/${FAKE_ID}/status`, [A]],
  ['post', `/api/hall-requests/${FAKE_ID}/withdraw`, ALL],
  ['get', '/api/admin/available-week-dates', ALL],
  ['get', '/api/admin/holidays', ALL],
  ['post', '/api/admin/holidays', [A]],
  ['delete', '/api/admin/holidays/2030-01-01', [A]],
  ['get', '/api/admin/usage-status?date=2026-12-22', ALL],
  ['get', '/api/admin/special-days', ALL],
  ['post', '/api/admin/special-days', [A]],
  ['delete', '/api/admin/special-days/2030-01-05', [A]],
  ['post', '/api/admin/free-slot-hall', [A]],
  ['get', '/api/hall-requests/0123456789abcdef01234567/pdf', ALL],
];
