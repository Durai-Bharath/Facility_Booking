/**
 * Every API endpoint and the roles allowed to call it (docs/DECISIONS.md). Used by the role-matrix
 * test, and by the route inventory test, which fails when an endpoint is missing from this list.
 */
const A = 'admin';
const S = 'secretary';
const F = 'faculty';
const R = 'student_rep';
const T = 'student';
export const ALL = [A, S, F, R, T];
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
  ['get', '/api/weekperiod-details', ALL],
  ['post', '/api/timetable', [A]],
  ['get', '/api/timetable?userId=faculty1', [A]],
  ['get', '/api/booking-history', [A, S, F, R]],
  ['get', '/api/rooms?periodId=1-1', [A, S, F, R]],
  ['get', '/api/labs?periodId=1-1', [A, S, F, R]],
  ['get', '/api/projectors?periodId=1-1', [A, S, F, R]],
  ['post', '/api/book-room', [F, R]],
  ['post', '/api/book-lab', [F, R]],
  ['post', '/api/book-projector', [F, R]],
  ['post', '/api/free-period/1-1', [F, R]],
  ['get', '/api/faculty/facilities/available?date=2026-12-22&slot=0', [A, S, F, R]],
  ['post', '/api/faculty/facilities/book', [S, F, R]],
  ['get', '/api/allFacilities', ALL],
  ['get', '/api/facilities/projectors', ALL],
  ['get', '/api/facilities/auditoriums', ALL],
  ['get', '/api/Facilities', [A]],
  ['post', '/api/facilities', [A]],
  ['put', `/api/facilities/${FAKE_ID}`, [A]],
  ['delete', `/api/facilities/${FAKE_ID}`, [A]],
  ['post', '/api/hall-request', [S, F, R]],
  ['get', '/api/hall-requests', [A, S, F, R]],
  ['get', '/api/hall-requests/filter', [A, S, F, R]],
  ['get', '/api/hall-requests/slots?hallName=H1&date=2026-12-22', [A, S, F, R]],
  ['post', `/api/hall-requests/${FAKE_ID}/status`, [A]],
  ['post', `/api/hall-requests/${FAKE_ID}/withdraw`, [S, F, R]],
  ['post', '/api/audi-request', [S, F]],
  ['get', '/api/audi-requests', [A, S, F, R]],
  ['post', `/api/audi-requests/${FAKE_ID}/status`, [A]],
  ['post', `/api/audi-requests/${FAKE_ID}/withdraw`, [S, F]],
  ['get', '/api/enrollment/courses', ALL],
  ['get', '/api/enrollment/all', [A]],
  ['get', '/api/enrollment/course-groups', [A]],
  ['post', '/api/enrollment', [A]],
  ['patch', '/api/enrollment/faculty1/courses/CS101', [A]],
  ['delete', '/api/enrollment/nobody', [A]],
  ['get', '/api/admin/available-week-dates', ALL],
  ['get', '/api/admin/holidays', ALL],
  ['post', '/api/admin/holidays', [A]],
  ['delete', '/api/admin/holidays/2030-01-01', [A]],
  ['get', '/api/admin/usage-status?date=2026-12-22', [A, S, F, R]],
  ['get', '/api/admin/special-days', ALL],
  ['post', '/api/admin/special-days', [A]],
  ['delete', '/api/admin/special-days/2030-01-05', [A]],
  ['get', '/api/admin/weektable-coverage', [A]],
  ['post', '/api/admin/generate-weektables', [A]],
  ['post', '/api/admin/free-slot-period', [A]],
  ['post', '/api/admin/free-slot-hall', [A]],
  ['get', '/api/hall-requests/0123456789abcdef01234567/pdf', [A, S, F, R]],
  ['get', '/api/audi-requests/0123456789abcdef01234567/pdf', [A, S, F, R]],
];
