/**
 * Live check of every API endpoint against a running backend and its real database.
 *
 * Usage (from backend/, with the server already running):
 *   node scripts/api-smoke.js [baseUrl]        # default http://localhost:8080
 *
 * Signs in with ADMIN_USERID / ADMIN_PASSWORD from .env, creates its own users (zt_*) and facilities
 * (ZT *), walks real workflows for every role, checks every role against every endpoint, then deletes
 * what it created and confirms nothing tagged is left. Refuses a server whose database is production
 * unless --allow-production is given. Run the server with MAIL_USER= MAIL_PASS= so nothing is emailed.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const { apiRouters } = require('../src/app');
const { buildConfig } = require('../src/config');
const { todayStr, addDays, dayOfWeek } = require('../src/lib/campusTime');

const BASE = (process.argv.find((a) => /^https?:\/\//.test(a)) || 'http://localhost:8080').replace(/\/$/, '');
const API = `${BASE}/api`;
const PASSWORD = 'Zt-smoke-123';
const USERS = { fac: 'zt_fac', fac2: 'zt_fac2', sec: 'zt_sec', rep: 'zt_rep', stu: 'zt_stu' };
const ROLE_OF = { zt_fac: 'faculty', zt_fac2: 'faculty', zt_sec: 'secretary', zt_rep: 'student_rep', zt_stu: 'student' };
const BULK = ['zt_bulk1', 'zt_bulk2'];
const F = { room1: 'ZT Room 1', room2: 'ZT Room 2', lab: 'ZT Lab 1', proj: 'ZT Projector 1', hall: 'ZT Hall', audi: 'ZT Auditorium' };
const PERIOD_TIMES = [['08:30', '09:20'], ['09:25', '10:15'], ['10:30', '11:20'], ['11:25', '12:15'], ['13:10', '14:00'], ['14:05', '14:55'], ['15:00', '15:50'], ['15:55', '16:45']];
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

const results = [];
const covered = new Set();
const tokens = {};

async function call(token, method, url, { body, form, raw } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = new FormData();
    for (const [k, v] of Object.entries(form)) payload.append(k, v);
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API}${url}`, { method, headers, body: payload });
  const type = res.headers.get('content-type') || '';
  const data = raw || !type.includes('json') ? await res.arrayBuffer() : await res.json();
  return { status: res.status, data, headers: res.headers };
}

/** Make a call, record it under its route template, and compare the status with what is expected. */
async function check(label, who, method, url, route, expected, opts = {}, verify) {
  const res = await call(tokens[who] ?? who, method, url, opts);
  covered.add(`${method.toUpperCase()} /api${route}`);
  const statusOk = [].concat(expected).includes(res.status);
  let note = '';
  if (statusOk && verify) {
    try { note = verify(res.data, res) || ''; } catch (e) { note = `FAILED CHECK: ${e.message}`; }
  }
  const ok = statusOk && !note.startsWith('FAILED');
  if (!statusOk) note = `got ${res.status}${res.data?.error ? ` "${res.data.error}"` : ''}`;
  results.push({ label, route: `${method.toUpperCase()} /api${route}`, who: typeof who === 'string' && who.length < 20 ? who : 'token', expected, status: res.status, ok, note });
  return res;
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

/** The next n working days (Mon–Fri) after today, in campus time. */
function nextWorkingDays(n, from = todayStr()) {
  const out = [];
  let d = from;
  while (out.length < n) {
    d = addDays(d, 1);
    const w = dayOfWeek(d);
    if (w >= 1 && w <= 5) out.push(d);
  }
  return out;
}

async function login(userId, password) {
  const res = await call(null, 'POST', '/login', { body: { userId, password } });
  if (res.status !== 200) throw new Error(`login ${userId} failed: ${res.status}`);
  tokens[userId] = res.data.token;
  return res.data.token;
}

async function main() {
  const config = buildConfig(process.env);
  const admin = config.initialAdmin;
  if (!admin) throw new Error('ADMIN_USERID, ADMIN_PASSWORD and ADMIN_EMAIL must be set in .env');

  const health = await fetch(`${BASE}/health`).then((r) => r.json()).catch(() => null);
  if (!health || !('database' in health)) throw new Error(`${BASE} is not this version of the backend (no JSON /health)`);
  if (health.database !== 'connected') throw new Error(`the server's database is ${health.database}`);

  // ── Sign-in ─────────────────────────────────────────────────────────────
  await check('login with a wrong password is refused', null, 'POST', '/login', '/login', 401, { body: { userId: admin.userId, password: 'wrong-password' } });
  await check('admin signs in', null, 'POST', '/login', '/login', 200, { body: { userId: admin.userId, password: admin.password } }, (d) => { tokens.admin = d.token; });
  await check('no token is refused', null, 'GET', '/users', '/users', 401);
  await check('a forged token is refused', 'not-a-token', 'GET', '/users', '/users', 401);

  // ── Facilities ───────────────────────────────────────────────────────────
  const ids = {};
  for (const [key, f] of Object.entries({
    room1: { name: F.room1, type: 'room' }, room2: { name: F.room2, type: 'room' }, lab: { name: F.lab, type: 'lab' },
    proj: { name: F.proj, type: 'projector' }, hall: { name: F.hall, type: 'hall', location: 'ZT Block', capacity: 60 },
    audi: { name: F.audi, type: 'auditorium', location: 'ZT Block', capacity: 400, features: ['AC'] },
  })) {
    await check(`add facility ${f.name}`, 'admin', 'POST', '/facilities', '/facilities', 201, { body: f }, (d) => { ids[key] = d._id; });
  }
  await check('a duplicate facility name is refused', 'admin', 'POST', '/facilities', '/facilities', 409, { body: { name: F.room1, type: 'room' } });
  await check('admin lists all facilities', 'admin', 'GET', '/Facilities', '/Facilities', 200, {}, (d) => assert(d.some((f) => f.name === F.room1), 'new room missing'));
  await check('admin edits hall details', 'admin', 'PUT', `/facilities/${ids.hall}`, '/facilities/:id', 200, { body: { capacity: 80, features: ['Projector'] } });

  // ── Users ────────────────────────────────────────────────────────────────
  for (const [userId, role] of Object.entries(ROLE_OF)) {
    await check(`register ${role} ${userId}`, 'admin', 'POST', '/register', '/register', 201, { body: { userId, password: PASSWORD, role, email: `${userId}@example.test` } });
  }
  await check('a duplicate user id is refused', 'admin', 'POST', '/register', '/register', 409, { body: { userId: USERS.fac, password: PASSWORD, role: 'faculty', email: 'x@example.test' } });
  await check('bulk register: new users created, duplicate reported', 'admin', 'POST', '/register/bulk', '/register/bulk', 200, {
    body: { users: [...BULK.map((u) => ({ userId: u, password: PASSWORD, role: 'student', email: `${u}@example.test` })), { userId: USERS.stu, password: PASSWORD, role: 'student', email: 'dup@example.test' }] },
  }, (d) => assert(d.created?.length === 2 && d.failed?.length === 1, `created ${d.created?.length}, failed ${d.failed?.length}`));
  for (const u of [...Object.keys(ROLE_OF), ...BULK]) await login(u, PASSWORD);
  await check('admin lists users (no passwords)', 'admin', 'GET', '/users', '/users', 200, {}, (d) => {
    const list = Array.isArray(d) ? d : d.users;
    assert(list.some((u) => u.userId === USERS.fac), 'zt_fac missing');
    assert(!JSON.stringify(list).includes('password'), 'password field returned');
  });
  await check('admin reads one user', 'admin', 'GET', `/users/${USERS.fac}`, '/users/:userId', 200);
  await check('a user reads their own profile', USERS.fac, 'GET', `/users/${USERS.fac}`, '/users/:userId', 200);
  await check("a user can't read someone else's profile", USERS.sec, 'GET', `/users/${USERS.fac}`, '/users/:userId', 403);

  // ── Enrollment and timetable ─────────────────────────────────────────────
  await check('enroll zt_fac in a course and a lab', 'admin', 'POST', '/enrollment', '/enrollment', [200, 201], {
    body: {
      facultyId: USERS.fac, staffName: 'ZT Faculty', courses: [
        { courseCode: 'ZT101', courseName: 'ZT Course', lab: false, studentReps: [USERS.rep], students: [USERS.stu] },
        { courseCode: 'ZT102L', courseName: 'ZT Lab Course', lab: true, studentReps: [USERS.rep], students: [USERS.stu] },
      ],
    },
  });
  await check('add a student to a course', 'admin', 'PATCH', `/enrollment/${USERS.fac}/courses/ZT101`, '/enrollment/:facultyId/courses/:courseCode', 200, { body: { addStudents: [BULK[0]] } });
  await check('admin lists enrollments', 'admin', 'GET', '/enrollment/all', '/enrollment/all', 200);
  await check('admin lists course groups', 'admin', 'GET', '/enrollment/course-groups', '/enrollment/course-groups', 200);
  for (const u of [USERS.fac, USERS.rep, USERS.stu]) {
    await check(`${u} sees their courses`, u, 'GET', '/enrollment/courses', '/enrollment/courses', 200, {}, (d) => assert(JSON.stringify(d).includes('ZT101'), 'ZT101 missing'));
  }

  const periods = [];
  for (let d = 1; d <= 5; d++) for (let p = 1; p <= 8; p++) {
    const cls = (p === 1 || p === 3) ? { courseCode: 'ZT101', staffName: 'ZT Faculty', roomNo: F.room1, free: false }
      : (p === 5) ? { courseCode: 'ZT102L', staffName: 'ZT Faculty', lab: F.lab, free: false } : {};
    periods.push({ periodNo: p, day: d, free: true, roomNo: '', courseCode: '', staffName: '', lab: '', startTime: PERIOD_TIMES[p - 1][0], endTime: PERIOD_TIMES[p - 1][1], ...cls });
  }
  await check('save zt_fac timetable', 'admin', 'POST', '/timetable', '/timetable', [200, 201], { body: { userId: USERS.fac, periods } });
  await check('admin reads the timetable', 'admin', 'GET', `/timetable?userId=${USERS.fac}`, '/timetable', 200, {}, (d) => assert(JSON.stringify(d).includes('ZT101'), 'class missing'));

  // ── Calendar and week generation ─────────────────────────────────────────
  const today = todayStr();
  const [d1, d2, d3, d4] = nextWorkingDays(4);
  await check('weeks generated so far (coverage)', 'admin', 'GET', '/admin/weektable-coverage', '/admin/weektable-coverage', 200);
  await check('generate weeks 70 days ahead', 'admin', 'POST', '/admin/generate-weektables', '/admin/generate-weektables', 200, { body: { tillDate: addDays(today, 70) } });
  await check('coverage after generating', 'admin', 'GET', '/admin/weektable-coverage', '/admin/weektable-coverage', 200);
  const farHoliday = nextWorkingDays(1, addDays(today, 90))[0];
  let farSaturday = addDays(today, 95);
  while (dayOfWeek(farSaturday) !== 6) farSaturday = addDays(farSaturday, 1);
  await check('add a holiday', 'admin', 'POST', '/admin/holidays', '/admin/holidays', [200, 201], { body: { dates: [farHoliday], label: 'ZT holiday' } });
  await check('everyone sees holidays', USERS.stu, 'GET', '/admin/holidays', '/admin/holidays', 200, {}, (d) => assert(JSON.stringify(d).includes(farHoliday), 'holiday missing'));
  await check('remove the holiday', 'admin', 'DELETE', `/admin/holidays/${farHoliday}`, '/admin/holidays/:date', 200);
  await check('add a special working Saturday', 'admin', 'POST', '/admin/special-days', '/admin/special-days', [200, 201], { body: { date: farSaturday, followsDay: 1, label: 'ZT Saturday' } });
  await check('everyone sees special days', USERS.rep, 'GET', '/admin/special-days', '/admin/special-days', 200);
  await check('remove the special Saturday', 'admin', 'DELETE', `/admin/special-days/${farSaturday}`, '/admin/special-days/:date', 200);
  await check('bookable dates', USERS.fac, 'GET', '/admin/available-week-dates', '/admin/available-week-dates', 200);

  // ── Today's periods (this week's view) ───────────────────────────────────
  for (const u of [USERS.fac, USERS.rep, USERS.stu]) {
    await check(`${u} loads this week's periods`, u, 'GET', '/weekperiod-details', '/weekperiod-details', 200, {}, (d) => assert(Array.isArray(d) || typeof d === 'object', 'unexpected body'));
  }
  const laterThisWeek = nextWorkingDays(1)[0];
  const sameWeek = dayOfWeek(laterThisWeek) > dayOfWeek(today) && dayOfWeek(today) >= 1;
  const weekDay = dayOfWeek(laterThisWeek);
  const pid = `2-${weekDay}`;
  await check('room availability for a period', USERS.fac, 'GET', `/rooms?periodId=${pid}`, '/rooms', 200);
  await check('lab availability for a period', USERS.rep, 'GET', `/labs?periodId=${pid}`, '/labs', 200);
  await check('projector availability for a period', USERS.fac, 'GET', `/projectors?periodId=${pid}`, '/projectors', 200);
  if (sameWeek) {
    await check('faculty books a room for a course', USERS.fac, 'POST', '/book-room', '/book-room', [200, 201], { body: { periodId: pid, roomName: F.room2, courseCode: 'ZT101' } });
    await check('the same room in the same period is refused', USERS.rep, 'POST', '/book-room', '/book-room', 409, { body: { periodId: pid, roomName: F.room2, courseCode: 'ZT101' } });
    await check('faculty adds a projector', USERS.fac, 'POST', '/book-projector', '/book-projector', [200, 201], { body: { periodId: pid, projectorName: F.proj } });
    await check('rep books a lab', USERS.rep, 'POST', '/book-lab', '/book-lab', [200, 201], { body: { periodId: `4-${weekDay}`, labName: F.lab, courseCode: 'ZT102L' } });
    await check("a student can't book", USERS.stu, 'POST', '/book-room', '/book-room', 403, { body: { periodId: pid, roomName: F.room1 } });
    await check('faculty frees their own booking', USERS.fac, 'POST', `/free-period/${pid}`, '/free-period/:periodId', 200);
  } else {
    for (const r of ['/book-room', '/book-lab', '/book-projector']) await check(`${r}: no later working day this week, checked validation only`, USERS.fac, 'POST', r, r, 400, { body: {} });
    await check('free-period with nothing booked', USERS.fac, 'POST', `/free-period/${pid}`, '/free-period/:periodId', [400, 403, 404, 409]);
  }

  // ── Facility Booking by date ─────────────────────────────────────────────
  await check('availability by date and period', USERS.sec, 'GET', `/faculty/facilities/available?date=${d1}&slot=1`, '/faculty/facilities/available', 200,
    {}, (d) => assert(JSON.stringify(d).includes(F.room2), 'room missing'));
  await check('secretary books a room by date', USERS.sec, 'POST', '/faculty/facilities/book', '/faculty/facilities/book', [200, 201], { body: { date: d1, slot: 1, facility: F.room2, type: 'room' } });
  await check('faculty books a projector by date', USERS.fac, 'POST', '/faculty/facilities/book', '/faculty/facilities/book', [200, 201], { body: { date: d1, slot: 1, facility: F.proj, type: 'projector' } });
  await check('the same slot by another user is refused', USERS.rep, 'POST', '/faculty/facilities/book', '/faculty/facilities/book', 409, { body: { date: d1, slot: 1, facility: F.room2, type: 'room' } });
  await check("a timetabled class's room is refused", USERS.sec, 'POST', '/faculty/facilities/book', '/faculty/facilities/book', 409, { body: { date: d1, slot: 0, facility: F.room1, type: 'room' } });
  await check('a missing field is explained', USERS.sec, 'POST', '/faculty/facilities/book', '/faculty/facilities/book', 400, { body: { date: d1, slot: 1 } }, (d) => assert(d.code === 'VALIDATION_ERROR', d.code));
  await check('more than 60 days ahead is refused', USERS.fac, 'POST', '/faculty/facilities/book', '/faculty/facilities/book', 400, { body: { date: nextWorkingDays(1, addDays(today, 61))[0], slot: 1, facility: F.room2, type: 'room' } });
  await check('usage on a date (admin)', 'admin', 'GET', `/admin/usage-status?date=${d1}`, '/admin/usage-status', 200);
  await check('usage on a date (faculty)', USERS.fac, 'GET', `/admin/usage-status?date=${d1}`, '/admin/usage-status', 200);

  // ── Privacy: own data only (Q5) ──────────────────────────────────────────
  await check('booking history: a user sees only their own', USERS.sec, 'GET', '/booking-history', '/booking-history', 200, {}, (d) => {
    const rows = Array.isArray(d) ? d : d.history || d.items || [];
    const others = rows.filter((r) => (r.userId?.userId || r.userIdText || r.userId) !== USERS.sec);
    assert(rows.length > 0, 'no rows');
    assert(others.length === 0, `${others.length} rows of other users`);
  });
  await check('booking history: admin sees everyone', 'admin', 'GET', '/booking-history', '/booking-history', 200, {}, (_, res) => `total ${res.headers.get('x-total-count')}`);
  await check("a student can't read booking history", USERS.stu, 'GET', '/booking-history', '/booking-history', 403);
  await check("non-admins can't see other users' emails", USERS.fac, 'GET', `/admin/usage-status?date=${d1}`, '/admin/usage-status', 200, {}, (d) => assert(!JSON.stringify(d).includes('@example.test'), 'email exposed'));

  // ── Hall requests ────────────────────────────────────────────────────────
  const pdf = () => new Blob([PDF], { type: 'application/pdf' });
  const idOf = async (who, list, eventName) => {
    const res = await call(tokens[who], 'GET', list);
    const found = (Array.isArray(res.data) ? res.data : res.data.requests || []).find((r) => r.eventName === eventName);
    assert(found, `${eventName} not found in ${list}`);
    return found._id;
  };
  await check('free hall times on a date', USERS.fac, 'GET', `/hall-requests/slots?hallName=${encodeURIComponent(F.hall)}&date=${d2}`, '/hall-requests/slots', 200);
  await check('faculty requests the hall', USERS.fac, 'POST', '/hall-request', '/hall-request', 200, { form: { hallName: F.hall, date: d2, startTime: '10:00', endTime: '11:00', eventName: 'ZT talk', pdf: pdf() } });
  const hallFac = await idOf(USERS.fac, '/hall-requests', 'ZT talk');
  await check('rep requests an overlapping time', USERS.rep, 'POST', '/hall-request', '/hall-request', 200, { form: { hallName: F.hall, date: d2, startTime: '10:30', endTime: '11:30', eventName: 'ZT club', pdf: pdf() } });
  const hallRep = await idOf(USERS.rep, '/hall-requests', 'ZT club');
  await check('a request without a PDF is refused', USERS.sec, 'POST', '/hall-request', '/hall-request', 400, { form: { hallName: F.hall, date: d2, startTime: '14:00', endTime: '15:00', eventName: 'ZT' } });
  await check("a student can't request a hall", USERS.stu, 'POST', '/hall-request', '/hall-request', 403, { form: { hallName: F.hall, date: d2, startTime: '14:00', endTime: '15:00', eventName: 'ZT', pdf: pdf() } });
  await check('faculty sees only their own requests', USERS.fac, 'GET', '/hall-requests', '/hall-requests', 200, {}, (d) => {
    const list = Array.isArray(d) ? d : d.requests || [];
    assert(list.length >= 1 && list.every((r) => (r.userId?.userId || r.userId) === USERS.fac), 'other users visible');
    assert(!JSON.stringify(list).includes('"data"'), 'PDF bytes in list');
  });
  await check('admin sees all pending requests', 'admin', 'GET', '/hall-requests?status=pending', '/hall-requests', 200, {}, (d) => assert((Array.isArray(d) ? d : d.requests).length >= 2, 'missing'));
  await check('hall request history (filtered)', 'admin', 'GET', `/hall-requests/filter?hallName=${encodeURIComponent(F.hall)}`, '/hall-requests/filter', 200);
  await check('owner downloads their PDF', USERS.fac, 'GET', `/hall-requests/${hallFac}/pdf`, '/hall-requests/:id/pdf', 200, { raw: true }, (_, res) => assert(res.headers.get('content-type').includes('pdf'), 'not a pdf'));
  await check("another user can't download it", USERS.rep, 'GET', `/hall-requests/${hallFac}/pdf`, '/hall-requests/:id/pdf', 404);
  await check('admin accepts the faculty request', 'admin', 'POST', `/hall-requests/${hallFac}/status`, '/hall-requests/:id/status', 200, { body: { status: 'accepted' } });
  await check('the overlapping request was rejected automatically', USERS.rep, 'GET', '/hall-requests', '/hall-requests', 200, {}, (d) => {
    const r = (Array.isArray(d) ? d : d.requests).find((x) => String(x._id) === String(hallRep));
    assert(r?.status === 'rejected', `status ${r?.status}`);
  });
  await check('a decided request cannot be decided again', 'admin', 'POST', `/hall-requests/${hallRep}/status`, '/hall-requests/:id/status', 409, { body: { status: 'accepted' } });
  await check('requester withdraws an accepted request', USERS.fac, 'POST', `/hall-requests/${hallFac}/withdraw`, '/hall-requests/:id/withdraw', 200);
  await check('secretary requests the hall', USERS.sec, 'POST', '/hall-request', '/hall-request', 200, { form: { hallName: F.hall, date: d3, startTime: '09:00', endTime: '10:00', eventName: 'ZT meeting', pdf: pdf() } });
  const hallSec = await idOf(USERS.sec, '/hall-requests', 'ZT meeting');
  await check('admin accepts it', 'admin', 'POST', `/hall-requests/${hallSec}/status`, '/hall-requests/:id/status', 200, { body: { status: 'accepted' } });
  await check('admin withdraws the accepted hall booking', 'admin', 'POST', '/admin/free-slot-hall', '/admin/free-slot-hall', 200, { body: { hallName: F.hall, date: d3, startTime: '09:00', endTime: '10:00', userId: USERS.sec } });

  // ── Auditorium requests ──────────────────────────────────────────────────
  await check('everyone can list auditoriums', USERS.stu, 'GET', '/facilities/auditoriums', '/facilities/auditoriums', 200, {}, (d) => assert(JSON.stringify(d).includes(F.audi), 'missing'));
  await check('secretary requests the auditorium', USERS.sec, 'POST', '/audi-request', '/audi-request', 200, { form: { venue: F.audi, date: d4, startTime: '09:30', endTime: '13:00', eventName: 'ZT day', additionalInfo: 'stage', pdf: pdf() } });
  const audi1 = await idOf(USERS.sec, '/audi-requests', 'ZT day');
  await check('faculty requests the auditorium', USERS.fac, 'POST', '/audi-request', '/audi-request', 200, { form: { venue: F.audi, date: d4, startTime: '14:00', endTime: '15:00', eventName: 'ZT seminar', pdf: pdf() } });
  const audi2 = await idOf(USERS.fac, '/audi-requests', 'ZT seminar');
  await check("a rep can't request the auditorium", USERS.rep, 'POST', '/audi-request', '/audi-request', 403, { form: { venue: F.audi, date: d4, startTime: '16:00', endTime: '17:00', eventName: 'ZT', pdf: pdf() } });
  await check('an unknown venue is refused', USERS.sec, 'POST', '/audi-request', '/audi-request', [400, 404], { form: { venue: 'Nowhere Hall', date: d4, startTime: '16:00', endTime: '17:00', eventName: 'ZT', pdf: pdf() } });
  await check('secretary sees own auditorium requests', USERS.sec, 'GET', '/audi-requests', '/audi-requests', 200, {}, (d) => assert((Array.isArray(d) ? d : d.requests).every((r) => (r.userId?.userId || r.userId) === USERS.sec), 'others visible'));
  await check('owner downloads the auditorium PDF', USERS.sec, 'GET', `/audi-requests/${audi1}/pdf`, '/audi-requests/:id/pdf', 200, { raw: true });
  await check('admin accepts one', 'admin', 'POST', `/audi-requests/${audi1}/status`, '/audi-requests/:id/status', 200, { body: { status: 'accepted' } });
  await check('admin rejects the other', 'admin', 'POST', `/audi-requests/${audi2}/status`, '/audi-requests/:id/status', 200, { body: { status: 'rejected' } });
  await check('requester withdraws the accepted one', USERS.sec, 'POST', `/audi-requests/${audi1}/withdraw`, '/audi-requests/:id/withdraw', 200);

  // ── Admin overrides ──────────────────────────────────────────────────────
  await check("admin frees a user's booking", 'admin', 'POST', '/admin/free-slot-period', '/admin/free-slot-period', 200, { body: { facilityName: F.room2, type: 'room', date: d1, periodNo: 2 } });
  await check('admin cancels a timetabled class for one date', 'admin', 'POST', '/admin/free-slot-period', '/admin/free-slot-period', 200, { body: { facilityName: F.room1, type: 'room', date: d1, periodNo: 1 } });

  // ── Facility rules ───────────────────────────────────────────────────────
  await check('stop bookings on a facility', 'admin', 'PUT', `/facilities/${ids.room2}`, '/facilities/:id', 200, { body: { bookable: false } });
  await check('a stopped facility cannot be booked', USERS.fac, 'POST', '/faculty/facilities/book', '/faculty/facilities/book', [400, 404], { body: { date: d2, slot: 6, facility: F.room2, type: 'room' } });
  await check('a facility in use cannot be deleted (K6)', 'admin', 'DELETE', `/facilities/${ids.room1}`, '/facilities/:id', 409, {}, (d) => assert(d.code === 'FACILITY_IN_USE', d.code));
  await check('everyone lists facilities', USERS.stu, 'GET', '/allFacilities', '/allFacilities', 200);
  await check('everyone lists projectors', USERS.rep, 'GET', '/facilities/projectors', '/facilities/projectors', 200);

  // ── Passwords ────────────────────────────────────────────────────────────
  const oldStu = tokens[USERS.stu];
  await check('a user changes their own password', USERS.stu, 'POST', '/account/password', '/account/password', 200, { body: { currentPassword: PASSWORD, newPassword: 'Zt-new-456' } });
  await check('a wrong current password is refused', USERS.rep, 'POST', '/account/password', '/account/password', [400, 401], { body: { currentPassword: 'nope', newPassword: 'Zt-new-456' } });
  await check('admin sets a new password', 'admin', 'POST', `/users/${BULK[1]}/password`, '/users/:userId/password', 200, { body: { newPassword: 'Zt-reset-789' } });
  await check('the old session of a reset user is signed out', BULK[1], 'GET', '/weekperiod-details', '/weekperiod-details', 401, {}, (d) => assert(d.code === 'PASSWORD_CHANGED', d.code));
  await check('the reset user signs in with the new password', null, 'POST', '/login', '/login', 200, { body: { userId: BULK[1], password: 'Zt-reset-789' } });
  tokens.oldStu = oldStu;

  // ── Every role against every endpoint ────────────────────────────────────
  const source = require('fs').readFileSync(path.join(__dirname, '..', 'tests', 'helpers', 'permissionMatrix.js'), 'utf8').replace(/^export /gm, '');
  const MATRIX = new Function(`${source}; return MATRIX;`)();
  const roleUser = { admin: 'admin', secretary: USERS.sec, faculty: USERS.fac, student_rep: USERS.rep, student: BULK[0] };
  let denied = 0; let deniedFail = 0; let anon = 0; let anonFail = 0;
  for (const [method, url, allowed] of MATRIX) {
    for (const role of Object.keys(roleUser).filter((r) => !allowed.includes(r))) {
      const res = await call(tokens[roleUser[role]], method.toUpperCase(), url.replace(/^\/api/, ''), method === 'get' ? {} : { body: {} });
      denied++;
      if (res.status !== 403) { deniedFail++; results.push({ label: `${role} must be refused`, route: `${method.toUpperCase()} ${url}`, who: role, expected: 403, status: res.status, ok: false, note: '' }); }
    }
    const res = await call(null, method.toUpperCase(), url.replace(/^\/api/, ''), method === 'get' ? {} : { body: {} });
    anon++;
    if (res.status !== 401) { anonFail++; results.push({ label: 'no token must be refused', route: `${method.toUpperCase()} ${url}`, who: 'none', expected: 401, status: res.status, ok: false, note: '' }); }
  }
  results.push({ label: `role matrix: ${denied} calls by roles not allowed`, route: 'all', who: 'each role', expected: 403, status: deniedFail ? 'see above' : 403, ok: deniedFail === 0, note: `${deniedFail} wrong` });
  results.push({ label: `role matrix: ${anon} calls without a token`, route: 'all', who: 'none', expected: 401, status: anonFail ? 'see above' : 401, ok: anonFail === 0, note: `${anonFail} wrong` });

  // ── Clean up through the API ─────────────────────────────────────────────
  await check('delete one user', 'admin', 'DELETE', `/users/${BULK[1]}`, '/users/:userId', 200);
  await check('delete the other test users', 'admin', 'POST', '/users/bulk-delete', '/users/bulk-delete', 200, { body: { userIds: [...Object.keys(ROLE_OF), BULK[0]] } });
  await check('remove the enrollment', 'admin', 'DELETE', `/enrollment/${USERS.fac}`, '/enrollment/:facultyId', [200, 404]);
  for (const [key, id] of Object.entries(ids)) {
    await check(`delete facility ${F[key]} (no longer in use)`, 'admin', 'DELETE', `/facilities/${id}`, '/facilities/:id', 200);
  }
}

/** Remove records the API keeps on purpose (history, decided requests) and count anything tagged that is left. */
async function purgeLeftovers(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });
  const db = mongoose.connection.db;
  const tagUser = { $regex: '^zt_' };
  const tagFacility = { $regex: '^ZT ' };
  const filters = {
    users: { userId: tagUser },
    bookinghistories: { $or: [{ userIdText: tagUser }, { 'facility.name': tagFacility }] },
    hallrequests: { $or: [{ userId: tagUser }, { hallName: tagFacility }] },
    auditoriumrequests: { $or: [{ userId: tagUser }, { venue: tagFacility }] },
    reservations: { $or: [{ bookedBy: tagUser }, { facultyId: tagUser }, { facilityName: tagFacility }] },
    weektables: { userId: tagUser },
    timetables: { userId: tagUser },
    enrollments: { facultyId: tagUser },
    facilities: { name: tagFacility },
    holidaydays: { label: 'ZT holiday' },
    specialworkingdays: { label: 'ZT Saturday' },
  };
  const purged = {};
  // A run that stopped early leaves its test timetable; its 40 periods live in their own collection.
  const periodIds = (await db.collection('timetables').find({ userId: tagUser }).toArray()).flatMap((t) => t.periods || []);
  if (periodIds.length) purged.periods = (await db.collection('periods').deleteMany({ _id: { $in: periodIds } })).deletedCount;
  const orphanViews = await db.collection('weektables').distinct('userId', filters.weektables);
  if (orphanViews.length) purged.weekViewsOf = orphanViews;
  for (const [name, filter] of Object.entries(filters)) {
    const r = await db.collection(name).deleteMany(filter);
    if (r.deletedCount) purged[name] = r.deletedCount;
  }
  const left = {};
  for (const [name, filter] of Object.entries(filters)) {
    const n = await db.collection(name).countDocuments(filter);
    if (n) left[name] = n;
  }
  await mongoose.disconnect();
  return { purged, left };
}

(async () => {
  const config = buildConfig(process.env);
  const isProd = config.isProduction;
  if (isProd && !process.argv.includes('--allow-production')) {
    console.error('Refusing: NODE_ENV is production. Pass --allow-production to run against production.');
    process.exit(2);
  }
  let failed = false;
  try {
    await main();
  } catch (e) {
    failed = true;
    console.error(`STOPPED: ${e.message}`);
  }
  const cleanup = await purgeLeftovers(config.mongoUri).catch((e) => ({ error: e.message.replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>') }));

  const routes = [];
  for (const [prefix, router] of apiRouters(config)) {
    for (const layer of router.stack) {
      if (!layer.route) continue;
      for (const m of Object.keys(layer.route.methods)) routes.push(`${m.toUpperCase()} /api${prefix}${layer.route.path}`.replace(/\/$/, ''));
    }
  }
  const missing = routes.filter((r) => !covered.has(r));

  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.label}  [${r.route}] expected ${r.expected}, got ${r.status}${r.note ? `  (${r.note})` : ''}`);
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n${pass}/${results.length} checks passed. Endpoints exercised: ${routes.length - missing.length}/${routes.length}.`);
  if (missing.length) console.log(`Not exercised: ${missing.join(', ')}`);
  console.log('Cleanup:', JSON.stringify(cleanup));
  process.exit(failed || pass !== results.length || missing.length || cleanup.error || Object.keys(cleanup.left || {}).length ? 1 : 0);
})();
