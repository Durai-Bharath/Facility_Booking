/**
 * Live check of every API endpoint against a running backend and its real database.
 *
 * Usage (from backend/, with the server already running):
 *   node scripts/api-smoke.js [baseUrl]        # default http://localhost:8080
 *
 * Signs in with ADMIN_USERID / ADMIN_PASSWORD from .env, creates its own records (users zt_*, everything
 * else "ZT …"), walks the real workflows, calls every endpoint as every role and without a token, then
 * deletes what it created and confirms nothing tagged is left. Refuses a production configuration unless
 * --allow-production is given. Run the server with MAIL_USER= MAIL_PASS= so nothing is emailed.
 */
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const { apiRouters } = require('../src/app');
const { buildConfig } = require('../src/config');
const { todayStr, addDays, dayOfWeek } = require('../src/lib/campusTime');

const BASE = (process.argv.find((a) => /^https?:\/\//.test(a)) || 'http://localhost:8080').replace(/\/$/, '');
const PASSWORD = 'Zt-smoke-123';
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
const ROLE_USER = { faculty: 'zt_fac', csea: 'zt_csea', student_rep: 'zt_rep' };
const TAGGED = /^ZT /;

const tokens = {};
const covered = new Set();
const failures = [];
let checks = 0;

function check(name, ok, detail = '') {
  checks += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ''}`);
}

async function call(who, method, url, body, { form = false } = {}) {
  const headers = tokens[who] ? { Authorization: `Bearer ${tokens[who]}` } : {};
  let payload;
  if (form) {
    payload = new FormData();
    for (const [k, v] of Object.entries(body)) payload.append(k, v);
    payload.append('pdf', new Blob([PDF], { type: 'application/pdf' }), 'a.pdf');
  } else if (body !== undefined && method !== 'GET') {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}/api${url}`, { method, headers, body: payload });
  covered.add(`${method} /api${url.split('?')[0]}`);
  const json = (res.headers.get('content-type') || '').includes('json');
  return { status: res.status, data: json ? await res.json() : null };
}

/** Calls and checks the status; returns the body. */
async function expect(status, name, who, method, url, body, options) {
  const r = await call(who, method, url, body, options);
  check(name, r.status === status, `expected ${status}, got ${r.status} ${r.data?.error || ''}`);
  return r.data;
}

async function login(who, userId, password) {
  const data = await expect(200, `login as ${userId}`, null, 'POST', '/login', { userId, password });
  tokens[who] = data?.token;
}

/** Days from tomorrow within a student rep's window that the calendar has open. */
async function openDay() {
  const dates = (await call('admin', 'GET', '/admin/available-week-dates')).data;
  const today = todayStr();
  const date = dates.find((d) => d > today && d <= addDays(today, 6) && dayOfWeek(d) <= 5);
  if (!date) throw new Error('No open weekday in the next 6 days; run this when there is one');
  return date;
}

async function workflows() {
  // Setup
  const program = await expect(201, 'add program', 'admin', 'POST', '/programs', { name: 'ZT Program', years: 2, batches: ['P'] });
  await expect(200, 'edit program', 'admin', 'PUT', `/programs/${program._id}`, { batches: ['P', 'Q'] });
  const course = await expect(201, 'add course', 'admin', 'POST', '/courses', { code: 'ZT 101', name: 'ZT Course' });
  await expect(200, 'edit course', 'admin', 'PUT', `/courses/${course._id}`, { name: 'ZT Course 2' });
  const many = await expect(200, 'bulk add courses', 'admin', 'POST', '/courses/bulk', { courses: [{ code: 'ZT 102', name: 'ZT Bulk' }, { code: 'ZT 101', name: 'Again' }] });
  check('bulk courses reports the duplicate', many?.created.length === 1 && many.failed.length === 1);
  const board = await expect(201, 'add facility type', 'admin', 'POST', '/facility-types', { name: 'ZT Board', kind: 'equipment' });
  await expect(200, 'rename facility type', 'admin', 'PUT', `/facility-types/${board._id}`, { name: 'ZT Smart Board' });
  await expect(200, 'list facility types', 'admin', 'GET', '/facility-types');
  const places = {};
  for (const [name, type, capacity] of [['ZT Room 1', 'room', 10], ['ZT Lab 1', 'lab', 10], ['ZT Projector', 'projector'], ['ZT Hall', 'hall', 50], ['ZT Board 1', board.key]]) {
    places[name] = await expect(201, `add ${name}`, 'admin', 'POST', '/facilities', { name, type, capacity });
  }
  await expect(200, 'edit facility', 'admin', 'PUT', `/facilities/${places['ZT Projector']._id}`, { location: 'ZT Store' });
  const { facility: closed } = await expect(201, 'close a facility for maintenance', 'admin', 'POST', `/facilities/${places['ZT Board 1']._id}/maintenance`, { from: todayStr(), to: addDays(todayStr(), 6), reason: 'ZT repair' }) || {};
  await expect(409, 'a closed facility cannot be booked', 'admin', 'POST', '/bookings', { date: await openDay(), periodNo: 8, facilityName: 'ZT Board 1' });
  await expect(200, 'remove the maintenance', 'admin', 'DELETE', `/facilities/${closed?._id}/maintenance/${closed?.maintenance[0]._id}`);
  const rep = { name: 'ZT Rep', password: PASSWORD, role: 'student_rep', program: 'ZT Program', year: 1, batch: 'P' };
  await expect(201, 'register faculty', 'admin', 'POST', '/register', { userId: 'zt_fac', password: PASSWORD, role: 'faculty', name: 'ZT Faculty', email: 'zt_fac@example.test' });
  const bulk = await expect(200, 'bulk register', 'admin', 'POST', '/register/bulk', { users: [
    { userId: 'zt_rep', email: 'zt_rep@example.test', ...rep }, { userId: 'zt_rep2', email: 'zt_rep2@example.test', ...rep },
    { userId: 'zt_csea', password: PASSWORD, role: 'csea', name: 'ZT CSEA', email: 'zt_csea@example.test' }, { userId: 'zt_bad', password: PASSWORD, role: 'student', name: 'ZT', email: 'x@example.test' },
  ] });
  check('bulk register reports the bad row', bulk?.created.length === 3 && bulk.failed.length === 1);
  for (const [role, userId] of Object.entries(ROLE_USER)) await login(role, userId, PASSWORD);
  await login('rep2', 'zt_rep2', PASSWORD);
  await expect(200, 'edit user', 'admin', 'PUT', '/users/zt_fac', { name: 'ZT Faculty 2' });

  // Semester: use one that is running, or add one around today.
  const date = await openDay();
  let semester = (await call('admin', 'GET', '/semesters')).data.find((s) => s.startDate <= date && s.endDate >= date);
  if (!semester) semester = await expect(201, 'add semester', 'admin', 'POST', '/semesters', { name: 'ZT Semester', startDate: addDays(date, -7), endDate: addDays(date, 14) });

  // Timetable
  const slot = { semesterId: semester._id, day: dayOfWeek(date), periodNo: 8, courseCode: 'ZT 101', facultyId: 'zt_fac', facilityName: 'ZT Room 1' };
  const { entry } = await expect(201, 'rep adds a class', 'student_rep', 'POST', '/timetable/entries', slot) || {};
  await expect(409, 'the same room is refused', 'rep2', 'POST', '/timetable/entries', slot);
  const mine = await expect(200, 'the other rep sees it', 'rep2', 'GET', `/timetable?semesterId=${semester._id}`);
  check('shared timetable', mine?.entries.length === 1);
  await expect(200, 'timetable options', 'student_rep', 'GET', `/timetable/options?semesterId=${semester._id}&day=1&periodNo=1`);
  await expect(200, 'rep edits the class', 'rep2', 'PUT', `/timetable/entries/${entry._id}`, { courseCode: 'ZT 101', facultyId: 'zt_fac', facilityName: 'ZT Lab 1', equipment: ['ZT Projector'] });
  await expect(200, 'dates of the class', 'student_rep', 'GET', `/timetable/entries/${entry._id}/dates`);
  const labBooking = { date, periodNo: 8, facilityName: 'ZT Lab 1' };
  await expect(409, 'a class holds its lab', 'admin', 'POST', '/bookings', labBooking);
  await expect(200, 'faculty frees the class', 'faculty', 'POST', `/timetable/entries/${entry._id}/free`, { date });
  const booked = await expect(201, 'a rep books the freed lab for an extra class', 'student_rep', 'POST', '/bookings', { ...labBooking, courseCode: 'ZT 101', facultyId: 'zt_fac' });
  await expect(403, 'CSEA cannot book by period', 'csea', 'POST', '/bookings', labBooking);
  const upcoming = await expect(200, 'upcoming bookings', 'rep2', 'GET', '/my-bookings');
  check('the class shares the booking', upcoming?.length === 1 && upcoming[0].courseCode === 'ZT 101');
  await expect(200, 'options on a date', 'student_rep', 'GET', `/timetable/options?date=${date}&periodNo=8`);
  await expect(409, 'a booked class cannot be restored', 'student_rep', 'POST', `/timetable/entries/${entry._id}/restore`, { date });
  await expect(403, "someone else's booking cannot be freed", 'rep2', 'DELETE', `/bookings/${booked?.id}`);
  await expect(200, 'the admin frees a booking', 'admin', 'DELETE', `/bookings/${booked?.id}`);
  await expect(200, 'rep restores the class', 'student_rep', 'POST', `/timetable/entries/${entry._id}/restore`, { date });
  for (const name of ['ZT Room 1', 'ZT Board 1']) {
    const own = await expect(201, `the admin books ${name}`, 'admin', 'POST', '/bookings', { date, periodNo: 8, facilityName: name });
    await expect(200, `the admin frees ${name}`, 'admin', 'DELETE', `/bookings/${own?.id}`);
  }
  const day = await expect(200, 'my day', 'faculty', 'GET', `/my-day?date=${date}`);
  check('my day shows the class', day?.items.some((i) => i.id === entry._id && i.status === 'on'));
  const usage = await expect(200, 'usage', 'csea', 'GET', `/admin/usage-status?date=${date}`);
  check('usage shows the class', usage?.['ZT Lab 1']?.usage[0].classLabel === 'ZT Program · Year 1 · Batch P');
  await expect(409, 'faculty in a timetable cannot be deleted', 'admin', 'DELETE', '/users/zt_fac');
  await expect(409, 'a facility in use cannot be deleted', 'admin', 'DELETE', `/facilities/${places['ZT Lab 1']._id}`);

  // Events: any facility, for a time range
  const event = (eventName, startTime, endTime, facilityName = 'ZT Hall') => ({ facilityName, date, startTime, endTime, eventName });
  const asked = await expect(201, 'CSEA requests a hall', 'csea', 'POST', '/event-bookings', event('ZT A', '10:00', '11:00'), { form: true });
  check('CSEA request is pending', asked?.status === 'pending');
  await expect(201, 'CSEA requests a room', 'csea', 'POST', '/event-bookings', event('ZT B', '12:00', '13:00', 'ZT Room 1'), { form: true });
  await expect(403, 'a rep cannot book events', 'student_rep', 'POST', '/event-bookings', event('ZT X', '12:00', '13:00'), { form: true });
  const waiting = await expect(200, 'usage with pending requests', 'faculty', 'GET', `/admin/usage-status?date=${date}`);
  check('pending requests are counted', waiting?.['ZT Hall']?.pending.length === 1 && waiting['ZT Room 1']?.pending.length === 1);
  const direct = await expect(201, 'faculty books a hall', 'faculty', 'POST', '/event-bookings', event('ZT C', '10:30', '11:30'), { form: true });
  check('faculty booking is accepted', direct?.status === 'accepted');
  const byName = Object.fromEntries((await call('admin', 'GET', '/requests')).data.filter((r) => TAGGED.test(r.facilityName)).map((r) => [r.eventName, r]));
  check('the overlapping request was rejected', byName['ZT A']?.status === 'rejected');
  await expect(200, 'admin accepts', 'admin', 'POST', `/requests/${byName['ZT B']?._id}/status`, { status: 'accepted' });
  await expect(200, 'request PDF', 'csea', 'GET', `/requests/${byName['ZT B']?._id}/pdf`);
  await expect(404, "someone else's PDF", 'faculty', 'GET', `/requests/${byName['ZT B']?._id}/pdf`);
  await expect(200, 'CSEA withdraws', 'csea', 'POST', `/requests/${byName['ZT B']?._id}/withdraw`);
  await expect(200, 'admin cancels an event', 'admin', 'POST', `/requests/${direct?.id}/status`, { status: 'withdrawn', reason: 'ZT reason' });

  // A hall for a class: requested by the rep, in the timetable once accepted
  const hallSlot = { semesterId: semester._id, day: slot.day, periodNo: 7, courseCode: 'ZT 101', facultyId: 'zt_fac', facilityName: 'ZT Hall' };
  await expect(403, 'a rep cannot take a hall directly', 'student_rep', 'POST', '/timetable/entries', hallSlot);
  const wanted = await expect(201, 'rep requests a hall for a class', 'student_rep', 'POST', '/class-requests', hallSlot);
  await expect(200, 'admin accepts the class request', 'admin', 'POST', `/requests/${wanted?.id}/status`, { status: 'accepted' });
  const inHall = (await call('student_rep', 'GET', `/timetable?semesterId=${semester._id}`)).data.entries.find((e) => e.facilityName === 'ZT Hall');
  check('the class is in the hall', Boolean(inHall));
  await expect(200, 'rep removes the class in the hall', 'student_rep', 'DELETE', `/timetable/entries/${inHall?._id}`);

  // Passwords and clean-up through the API
  const { status: asked2 } = await call(null, 'POST', '/password-reset', { userId: 'zt_nobody' });
  check('reset link request (200, or 503 while email is off)', [200, 503].includes(asked2), `got ${asked2}`);
  await expect(400, 'an unknown reset link is refused', null, 'POST', '/password-reset/confirm', { token: '0'.repeat(64), newPassword: PASSWORD });
  await expect(200, 'admin resets a password', 'admin', 'POST', '/users/zt_rep2/password', { newPassword: 'Zt-reset-456' });
  await login('rep2', 'zt_rep2', 'Zt-reset-456');
  await expect(200, 'own password change', 'rep2', 'POST', '/account/password', { currentPassword: 'Zt-reset-456', newPassword: PASSWORD });
  await everyRole();
  await expect(200, 'rep removes the class', 'student_rep', 'DELETE', `/timetable/entries/${entry._id}`);
  await expect(200, 'bulk delete', 'admin', 'POST', '/users/bulk-delete', { userIds: ['zt_rep2'] });
  for (const userId of Object.values(ROLE_USER)) await expect(200, `delete ${userId}`, 'admin', 'DELETE', `/users/${userId}`);
  for (const f of Object.values(places)) await expect(200, `delete ${f.name}`, 'admin', 'DELETE', `/facilities/${f._id}`);
  await expect(200, 'delete facility type', 'admin', 'DELETE', `/facility-types/${board._id}`);
  const extra = (await call('admin', 'GET', '/courses')).data.find((c) => c.code === 'ZT 102');
  await expect(200, 'delete bulk course', 'admin', 'DELETE', `/courses/${extra?._id}`);
  await expect(200, 'delete course', 'admin', 'DELETE', `/courses/${course._id}`);
  await expect(200, 'delete program', 'admin', 'DELETE', `/programs/${program._id}`);
  if (semester.name === 'ZT Semester') await expect(200, 'delete semester', 'admin', 'DELETE', `/semesters/${semester._id}`);
}

/** Every endpoint as every role (harmless input), and without a token. */
async function everyRole() {
  const source = fs.readFileSync(path.join(__dirname, '../tests/helpers/permissionMatrix.js'), 'utf8').replace(/^export /gm, '');
  const { MATRIX, ALL } = new Function(`${source}\nreturn { MATRIX, ALL };`)();
  for (const [method, url, allowed] of MATRIX) {
    const verb = method.toUpperCase();
    const target = url.replace(/^\/api/, '');
    const anonymous = await call(null, verb, target, {});
    check(`${verb} ${url} without a token`, anonymous.status === 401, `got ${anonymous.status}`);
    for (const role of ALL) {
      const { status } = await call(role, verb, target, {});
      const ok = allowed.includes(role) ? ![401, 403].includes(status) && status < 500 : status === 403;
      check(`${verb} ${url} as ${role}`, ok, `got ${status}`);
    }
  }
}

/** Removes anything tagged that a failed run left behind. Returns how many records it found. */
async function purge(config) {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 20000, autoIndex: false });
  const col = (name) => mongoose.connection.collection(name);
  const users = /^zt_/;
  const entries = (await col('timetableentries').find({ courseCode: TAGGED }).toArray()).map((e) => e._id);
  let left = 0;
  for (const [name, filter] of [
    ['classcancellations', { entryId: { $in: entries } }], ['timetableentries', { courseCode: TAGGED }],
    ['reservations', { bookedBy: users }], ['users', { userId: users }], ['facilities', { name: TAGGED }],
    ['courses', { code: TAGGED }], ['facilitytypes', { name: TAGGED }], ['programs', { name: TAGGED }], ['semesters', { name: 'ZT Semester' }],
  ]) left += (await col(name).deleteMany(filter)).deletedCount;
  // Requests and history outlive their users by design; the test's own are removed.
  await col('facilityrequests').deleteMany({ userId: users });
  await col('bookinghistories').deleteMany({ userIdText: users });
  await col('bookinghistories').deleteMany({ 'facility.name': TAGGED });
  await mongoose.disconnect();
  return left;
}

(async () => {
  const config = buildConfig(process.env);
  if (config.isProduction && !process.argv.includes('--allow-production')) {
    console.error('Refusing: NODE_ENV is production. Pass --allow-production to run anyway.');
    process.exit(2);
  }
  if (!config.initialAdmin) throw new Error('ADMIN_USERID, ADMIN_PASSWORD and ADMIN_EMAIL must be set in .env');
  await purge(config);
  await login('admin', config.initialAdmin.userId, config.initialAdmin.password);
  let crashed = null;
  try {
    await workflows();
  } catch (err) {
    crashed = err;
  }
  const left = await purge(config);
  if (!crashed) check('nothing tagged was left behind', left === 0, `${left} record(s) removed`);

  const routes = apiRouters(config).flatMap(([prefix, router]) => router.stack.filter((l) => l.route)
    .flatMap((l) => Object.keys(l.route.methods).map((m) => `${m.toUpperCase()} /api${prefix}${l.route.path}`)));
  const called = (route) => {
    const [method, pattern] = route.split(' ');
    const regex = new RegExp(`^${pattern.replace(/:[A-Za-z]+/g, '[^/]+')}/?$`);
    return [...covered].some((c) => c.startsWith(`${method} `) && regex.test(c.split(' ')[1]));
  };
  const missed = routes.filter((r) => !called(r));
  check('every endpoint was called', missed.length === 0, missed.join(', '));

  console.log(`${checks - failures.length}/${checks} checks passed; ${routes.length - missed.length}/${routes.length} endpoints called.`);
  failures.forEach((f) => console.log(`  FAILED ${f}`));
  if (crashed) console.log(`  STOPPED ${crashed.message}`);
  process.exit(failures.length || crashed ? 1 : 0);
})().catch((e) => {
  console.error(`FAILED: ${e.message.replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>')}`);
  process.exit(1);
});
