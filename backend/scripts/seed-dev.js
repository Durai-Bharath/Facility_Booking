/**
 * Clears the development database and fills it with realistic test data, through the real API so
 * every booking rule applies. The data is described in docs/TEST_DATA.md.
 *
 * Usage (from backend/, with the server running on the development database, mail off):
 *   MAIL_USER= MAIL_PASS= PORT=8090 npm start            # in another terminal
 *   node scripts/seed-dev.js http://localhost:8090         # dry run: says what it would clear
 *   node scripts/seed-dev.js http://localhost:8090 --confirm
 *
 * Keeps the ADMIN_USERID account (the server creates it only at startup) and deletes everything
 * else. Refuses to run when NODE_ENV is production. Every seeded user has the password Test@123.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const { buildConfig } = require('../src/config');
const { todayStr, addDays, dayOfWeek } = require('../src/lib/campusTime');
const { PERIOD_TIMES } = require('../src/services/schedule');

const BASE = (process.argv.find((a) => /^https?:\/\//.test(a)) || 'http://localhost:8080').replace(/\/$/, '');
const API = `${BASE}/api`;
const CONFIRM = process.argv.includes('--confirm');
const PASSWORD = 'Test@123';
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<< /Type /Catalog >>endobj\ntrailer<< /Root 1 0 R >>\n%%EOF\n');

const tokens = {};

async function call(who, method, url, { body, form } = {}) {
  const headers = { Authorization: `Bearer ${tokens[who]}` };
  let payload;
  if (form) {
    payload = new FormData();
    for (const [k, v] of Object.entries(form)) payload.append(k, v);
    payload.append('pdf', new Blob([PDF], { type: 'application/pdf' }), 'request.pdf');
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API}${url}`, { method, headers, body: payload });
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
  if (!res.ok) throw new Error(`${method} ${url} as ${who}: ${res.status} ${data?.error || ''}`);
  return data;
}

async function login(userId, password = PASSWORD) {
  const res = await fetch(`${API}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId, password }) });
  if (!res.ok) throw new Error(`login ${userId}: ${res.status}`);
  tokens[userId] = (await res.json()).token;
}

/** Working days (Mon–Fri) after today, in campus time. */
function workingDays(n, from = todayStr()) {
  const out = [];
  let d = from;
  while (out.length < n) {
    d = addDays(d, 1);
    if (dayOfWeek(d) >= 1 && dayOfWeek(d) <= 5) out.push(d);
  }
  return out;
}

// ── The data ────────────────────────────────────────────────────────────────

const FACILITIES = [
  ...['KP101', 'KP102', 'KP103', 'KP104', 'KP105', 'KP106'].map((name) => ({ name, type: 'room' })),
  { name: 'CS Lab 1', type: 'lab' }, { name: 'CS Lab 2', type: 'lab' }, { name: 'IT Lab', type: 'lab' },
  ...['P1', 'P2', 'P3', 'P4'].map((name) => ({ name, type: 'projector' })),
  { name: 'Seminar Hall A', type: 'hall', location: 'Block C, 1st floor', capacity: 120, features: ['Projector', 'AC', 'Sound system'] },
  { name: 'Seminar Hall B', type: 'hall', location: 'Block C, 2nd floor', capacity: 80, features: ['Projector'] },
  { name: 'Vivekananda Auditorium', type: 'auditorium', location: 'Block A', capacity: 500, features: ['AC', 'Stage lighting'] },
  { name: 'Tag Auditorium', type: 'auditorium', location: 'Block B', capacity: 300, features: ['AC'] },
];

const USERS = [
  ['fac1', 'faculty'], ['fac2', 'faculty'], ['fac3', 'faculty'], ['fac4', 'faculty'],
  ['sec1', 'secretary'], ['sec2', 'secretary'],
  ['rep1', 'student_rep'], ['rep2', 'student_rep'], ['rep3', 'student_rep'],
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => [`stu${i}`, 'student']),
];

const GROUP_A = ['stu1', 'stu2', 'stu3', 'stu4'];
const GROUP_B = ['stu5', 'stu6', 'stu7', 'stu8'];
const ENROLLMENTS = [
  { facultyId: 'fac1', staffName: 'Dr. Meena Rao', courses: [
    { courseCode: 'CS101', courseName: 'Data Structures (Section A)', lab: false, studentReps: ['rep1'], students: GROUP_A },
    { courseCode: 'CS102L', courseName: 'Data Structures Lab', lab: true, studentReps: ['rep1'], students: GROUP_A },
  ] },
  { facultyId: 'fac2', staffName: 'Dr. Arjun Kumar', courses: [
    { courseCode: 'CS201', courseName: 'Database Systems', lab: false, studentReps: ['rep2'], students: GROUP_B },
    { courseCode: 'CS202L', courseName: 'Database Systems Lab', lab: true, studentReps: ['rep2'], students: GROUP_B },
  ] },
  { facultyId: 'fac3', staffName: 'Dr. Priya Sharma', courses: [
    { courseCode: 'MA101', courseName: 'Engineering Mathematics', lab: false, studentReps: ['rep3'], students: [...GROUP_A, ...GROUP_B] },
  ] },
  { facultyId: 'fac4', staffName: 'Dr. Rahul Nair', courses: [
    { courseCode: 'CS101', courseName: 'Data Structures (Section B)', lab: false, studentReps: ['rep2'], students: GROUP_B },
  ] },
];

// [day 1–5, period 1–8, course, room or lab]
const TIMETABLES = {
  fac1: { staff: 'Dr. Meena Rao', classes: [
    [1, 1, 'CS101', 'KP101'], [2, 2, 'CS101', 'KP101'], [3, 1, 'CS101', 'KP101'], [4, 3, 'CS101', 'KP101'], [5, 2, 'CS101', 'KP101'],
    [1, 5, 'CS102L', 'CS Lab 1'], [1, 6, 'CS102L', 'CS Lab 1'], [4, 5, 'CS102L', 'CS Lab 1'], [4, 6, 'CS102L', 'CS Lab 1'],
  ] },
  fac2: { staff: 'Dr. Arjun Kumar', classes: [
    [1, 2, 'CS201', 'KP102'], [2, 1, 'CS201', 'KP102'], [3, 3, 'CS201', 'KP102'], [5, 1, 'CS201', 'KP102'],
    [3, 5, 'CS202L', 'CS Lab 2'], [3, 6, 'CS202L', 'CS Lab 2'],
  ] },
  fac3: { staff: 'Dr. Priya Sharma', classes: [
    [1, 3, 'MA101', 'KP103'], [2, 3, 'MA101', 'KP103'], [4, 1, 'MA101', 'KP103'], [5, 4, 'MA101', 'KP103'],
  ] },
  fac4: { staff: 'Dr. Rahul Nair', classes: [
    [1, 4, 'CS101', 'KP104'], [3, 2, 'CS101', 'KP104'], [4, 2, 'CS101', 'KP104'], [5, 3, 'CS101', 'KP104'],
  ] },
};

function timetablePeriods({ staff, classes }) {
  const periods = [];
  for (let day = 1; day <= 5; day++) {
    for (let periodNo = 1; periodNo <= 8; periodNo++) {
      const c = classes.find(([d, p]) => d === day && p === periodNo);
      const isLab = c && /Lab/.test(c[3]);
      periods.push({
        periodNo, day, free: !c, courseCode: c?.[2] || '', staffName: c ? staff : '',
        roomNo: c && !isLab ? c[3] : '', lab: isLab ? c[3] : '', ...PERIOD_TIMES[periodNo - 1],
      });
    }
  }
  return periods;
}

// ── Steps ───────────────────────────────────────────────────────────────────

async function clearDatabase(config) {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 20000 });
  const db = mongoose.connection.db;
  const keep = config.initialAdmin.userId;
  const counts = {};
  for (const { name } of await db.listCollections().toArray()) {
    const filter = name === 'users' ? { userId: { $ne: keep } } : name === 'weektables' ? { userId: { $ne: keep } } : {};
    counts[name] = CONFIRM ? (await db.collection(name).deleteMany(filter)).deletedCount : await db.collection(name).countDocuments(filter);
  }
  const host = new URL(config.mongoUri).hostname;
  await mongoose.disconnect();
  return { host, counts };
}

async function seed() {
  const admin = 'admin';
  const config = buildConfig(process.env);
  await login(config.initialAdmin.userId, config.initialAdmin.password);
  tokens[admin] = tokens[config.initialAdmin.userId];
  const today = todayStr();
  const w = workingDays(12);

  for (const f of FACILITIES) await call(admin, 'POST', '/facilities', { body: f });
  await call(admin, 'POST', '/register/bulk', {
    body: { users: USERS.map(([userId, role]) => ({ userId, password: PASSWORD, role, email: `${userId}@example.com` })) },
  });
  for (const [userId] of USERS) await login(userId);

  for (const e of ENROLLMENTS) await call(admin, 'POST', '/enrollment', { body: e });
  for (const [userId, t] of Object.entries(TIMETABLES)) await call(admin, 'POST', '/timetable', { body: { userId, periods: timetablePeriods(t) } });

  // Calendar: two holidays and a working Saturday that runs Monday's timetable.
  await call(admin, 'POST', '/admin/holidays', { body: { dates: ['2027-01-15'], label: 'Pongal' } });
  await call(admin, 'POST', '/admin/holidays', { body: { dates: ['2027-01-26'], label: 'Republic Day' } });
  await call(admin, 'POST', '/admin/special-days', { body: { date: '2027-01-09', followsDay: 1, label: 'Compensatory working day' } });
  await call(admin, 'POST', '/admin/generate-weektables', { body: { tillDate: addDays(today, 60) } });

  // Bookings by date (Facility Booking page). slot is 0-based: slot 3 is period 4.
  const byDate = (who, date, slot, facility, type) => call(who, 'POST', '/faculty/facilities/book', { body: { date, slot, facility, type } });
  await byDate('fac1', w[0], 3, 'KP105', 'room');
  await byDate('fac1', w[0], 3, 'P1', 'projector');
  await byDate('fac2', w[1], 6, 'IT Lab', 'lab');
  await byDate('fac3', w[2], 4, 'KP106', 'room');
  await byDate('sec1', w[1], 1, 'KP106', 'room');
  await byDate('sec2', w[3], 6, 'KP105', 'room');
  await byDate('rep1', w[0], 7, 'IT Lab', 'lab');
  await byDate('rep2', w[2], 7, 'KP104', 'room');
  await byDate('fac4', w[4], 0, 'P2', 'projector');

  // Bookings for a course from Today's Periods (this week only; shown to the whole course group).
  const thisWeek = w.filter((d) => d < addDays(today, 7 - ((dayOfWeek(today) + 6) % 7)));
  if (thisWeek.length) {
    const day = dayOfWeek(thisWeek[0]);
    await call('rep1', 'POST', '/book-room', { body: { periodId: `7-${day}`, roomName: 'KP106', courseCode: 'CS101', facultyId: 'fac1' } });
    // fac2 adds a projector to one of their own classes that day, if they teach one.
    const fac2Class = TIMETABLES.fac2.classes.find(([d, , , place]) => d === day && !/Lab/.test(place));
    if (fac2Class) await call('fac2', 'POST', '/book-projector', { body: { periodId: `${fac2Class[1]}-${day}`, projectorName: 'P3' } });
  }

  // Hall requests: accepted, auto-rejected (overlap), rejected, pending, withdrawn.
  const hall = (who, hallName, date, startTime, endTime, eventName) =>
    call(who, 'POST', '/hall-request', { form: { hallName, date, startTime, endTime, eventName } });
  const idOf = async (who, list, eventName) => (await call(who, 'GET', list)).find((r) => r.eventName === eventName)._id;
  await hall('fac1', 'Seminar Hall A', w[1], '10:00', '12:00', 'Guest Lecture on AI');
  await hall('rep1', 'Seminar Hall A', w[1], '11:00', '12:30', 'Coding Club Meetup');
  await hall('rep2', 'Seminar Hall A', w[2], '15:00', '16:30', 'Inter-class Quiz');
  await hall('sec1', 'Seminar Hall B', w[2], '14:00', '15:00', 'Department Meeting');
  await hall('fac3', 'Seminar Hall B', w[3], '09:00', '11:00', 'Mathematics Workshop');
  await hall('fac2', 'Seminar Hall A', w[5], '13:30', '15:30', 'Project Review');
  await hall('fac4', 'Seminar Hall B', w[4], '10:00', '11:00', 'Section B Doubt Session');
  await call(admin, 'POST', `/hall-requests/${await idOf('fac1', '/hall-requests', 'Guest Lecture on AI')}/status`, { body: { status: 'accepted' } });
  await call(admin, 'POST', `/hall-requests/${await idOf('rep2', '/hall-requests', 'Inter-class Quiz')}/status`, { body: { status: 'rejected' } });
  await call(admin, 'POST', `/hall-requests/${await idOf('fac2', '/hall-requests', 'Project Review')}/status`, { body: { status: 'accepted' } });
  await call('fac4', 'POST', `/hall-requests/${await idOf('fac4', '/hall-requests', 'Section B Doubt Session')}/withdraw`);

  // Auditorium requests.
  const audi = (who, venue, date, startTime, endTime, eventName, additionalInfo = '') =>
    call(who, 'POST', '/audi-request', { form: { venue, date, startTime, endTime, eventName, additionalInfo } });
  await audi('fac2', 'Tag Auditorium', w[9], '10:00', '16:00', 'Tech Symposium 2027', 'Needs 4 wireless microphones');
  await audi('sec1', 'Vivekananda Auditorium', workingDays(1, addDays(today, 24))[0], '09:30', '13:00', 'Annual Day Celebrations', 'Stage decoration from 8:00');
  await audi('sec2', 'Vivekananda Auditorium', workingDays(1, addDays(today, 40))[0], '15:00', '18:00', 'Alumni Meet');
  await audi('fac1', 'Tag Auditorium', w[11], '14:00', '16:00', 'Research Seminar');
  await call(admin, 'POST', `/audi-requests/${await idOf('fac2', '/audi-requests', 'Tech Symposium 2027')}/status`, { body: { status: 'accepted' } });
  await call(admin, 'POST', `/audi-requests/${await idOf('fac1', '/audi-requests', 'Research Seminar')}/status`, { body: { status: 'rejected' } });

  return { today, workingDays: w };
}

(async () => {
  const config = buildConfig(process.env);
  if (config.isProduction) {
    console.error('Refusing: NODE_ENV is production. This script is for the development database only.');
    process.exit(2);
  }
  if (!config.initialAdmin) throw new Error('ADMIN_USERID, ADMIN_PASSWORD and ADMIN_EMAIL must be set in .env');
  const health = await fetch(`${BASE}/health`).then((r) => r.json()).catch(() => null);
  if (!health?.database) throw new Error(`${BASE} is not this version of the backend`);

  const cleared = await clearDatabase(config);
  console.log(`Target: ${cleared.host} (${config.env})`);
  console.log(`${CONFIRM ? 'Deleted' : 'Would delete'} (keeping the ${config.initialAdmin.userId} account):`, JSON.stringify(cleared.counts));
  if (!CONFIRM) {
    console.log('Dry run. Re-run with --confirm to clear and seed.');
    return;
  }
  const { today, workingDays: w } = await seed();
  console.log(`Seeded. Today is ${today}; the next working days are ${w.slice(0, 6).join(', ')}.`);
})().catch((e) => {
  console.error(`FAILED: ${e.message.replace(/mongodb(\+srv)?:\/\/\S+/g, '<uri>')}`);
  process.exit(1);
});
