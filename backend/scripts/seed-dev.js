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
 * else, including collections of older versions. Refuses to run when NODE_ENV is production. Every seeded user has the password Test@123.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const mongoose = require('mongoose');
const { buildConfig } = require('../src/config');
const { todayStr, addDays, dayOfWeek } = require('../src/lib/campusTime');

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
  ...[['KP101', 60], ['KP102', 60], ['KP103', 70], ['KP104', 45], ['KP105', 45], ['KP106', 30]].map(([name, capacity]) => ({ name, type: 'room', capacity, location: 'KP Block' })),
  { name: 'CS Lab 1', type: 'lab', capacity: 40 }, { name: 'CS Lab 2', type: 'lab', capacity: 40 }, { name: 'IT Lab', type: 'lab', capacity: 30 },
  ...['P1', 'P2', 'P3', 'P4'].map((name) => ({ name, type: 'projector' })),
  { name: 'Seminar Hall A', type: 'hall', location: 'Block C, 1st floor', capacity: 120, features: ['Projector', 'AC', 'Sound system'] },
  { name: 'Seminar Hall B', type: 'hall', location: 'Block C, 2nd floor', capacity: 80, features: ['Projector'] },
];

const PROGRAMS = [
  { name: 'BE CSE', years: 4, batches: ['P', 'Q', 'N'] },
  { name: 'ME CSE', years: 2 },
  { name: 'ME CSE (DSCS)', years: 2 },
];

const COURSES = [
  ['CS101', 'DBMS'], ['CS102', 'Data Structures'], ['CS103L', 'DBMS Lab'], ['MA101', 'Engineering Mathematics'],
  ['CP501', 'Advanced Algorithms'], ['CP502', 'Machine Learning'], ['CP503', 'Cloud Computing'],
];

const BE2 = (batch) => ({ role: 'student_rep', program: 'BE CSE', year: 2, batch });
const ME1 = { role: 'student_rep', program: 'ME CSE', year: 1, batch: '' };
const USERS = [
  { userId: 'fac1', role: 'faculty', name: 'Dr. John Doe' },
  { userId: 'fac2', role: 'faculty', name: 'Dr. Meena Rao' },
  { userId: 'fac3', role: 'faculty', name: 'Dr. Arjun Kumar' },
  { userId: 'fac4', role: 'faculty', name: 'Dr. Priya Sharma' },
  { userId: 'csea1', role: 'csea', name: 'Ravi Menon' }, { userId: 'csea2', role: 'csea', name: 'Divya Nair' },
  { userId: 'rep1', name: 'Asha Kumar', ...BE2('P') }, { userId: 'rep2', name: 'Vikram Rao', ...BE2('P') },
  { userId: 'rep3', name: 'Nila Devi', ...BE2('Q') },
  { userId: 'rep4', name: 'Kiran Das', ...ME1 }, { userId: 'rep5', name: 'Fathima Ali', ...ME1 },
];

// Entered by the first rep of each class: [day 1–5, period 1–8, course, faculty, room or lab]
const TIMETABLES = {
  rep1: [ // BE CSE, Year 2, Batch P
    [1, 1, 'CS101', 'fac1', 'KP101'], [1, 2, 'MA101', 'fac4', 'KP101'], [2, 1, 'CS102', 'fac2', 'KP101'], [2, 3, 'CS101', 'fac1', 'KP101'],
    [3, 1, 'CS101', 'fac1', 'KP101'], [3, 5, 'CS103L', 'fac1', 'CS Lab 1'], [3, 6, 'CS103L', 'fac1', 'CS Lab 1'],
    [4, 2, 'MA101', 'fac4', 'KP101'], [4, 3, 'CS102', 'fac2', 'KP101'], [5, 1, 'CS101', 'fac1', 'KP101'], [5, 4, 'CS102', 'fac2', 'KP101'],
  ],
  rep3: [ // BE CSE, Year 2, Batch Q
    [1, 1, 'CS102', 'fac2', 'KP102'], [1, 3, 'CS101', 'fac1', 'KP102'], [2, 2, 'MA101', 'fac4', 'KP102'], [3, 2, 'CS102', 'fac2', 'KP102'],
    [4, 1, 'CS101', 'fac1', 'KP102'], [4, 5, 'CS103L', 'fac1', 'CS Lab 1'], [4, 6, 'CS103L', 'fac1', 'CS Lab 1'], [5, 3, 'MA101', 'fac4', 'KP102'],
  ],
  rep4: [ // ME CSE, Year 1. Wednesday period 4 is an elective: two courses at once.
    [1, 4, 'CP501', 'fac3', 'KP104'], [2, 4, 'CP501', 'fac3', 'KP104'], [3, 4, 'CP502', 'fac3', 'KP104'], [3, 4, 'CP503', 'fac2', 'KP105'],
    [5, 2, 'CP501', 'fac3', 'KP104'],
  ],
};

// ── Steps ───────────────────────────────────────────────────────────────────

async function clearDatabase(config) {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 20000 });
  const db = mongoose.connection.db;
  const keep = config.initialAdmin.userId;
  const counts = {};
  for (const { name } of await db.listCollections().toArray()) {
    const filter = name === 'users' ? { userId: { $ne: keep } } : {};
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
  for (const p of PROGRAMS) await call(admin, 'POST', '/programs', { body: p });
  await call(admin, 'POST', '/courses/bulk', { body: { courses: COURSES.map(([code, name]) => ({ code, name })) } });
  const semester = await call(admin, 'POST', '/semesters', { body: { name: 'Even Semester 2026-27', startDate: addDays(today, -8), endDate: addDays(today, 129) } });
  const { failed } = await call(admin, 'POST', '/register/bulk', {
    body: { users: USERS.map((u) => ({ ...u, password: PASSWORD, email: `${u.userId}@example.com` })) },
  });
  if (failed.length) throw new Error(`Users not created: ${JSON.stringify(failed)}`);
  for (const { userId } of USERS) await login(userId);

  for (const [rep, classes] of Object.entries(TIMETABLES)) {
    for (const [day, periodNo, courseCode, facultyId, facilityName] of classes) {
      await call(rep, 'POST', '/timetable/entries', { body: { semesterId: semester._id, day, periodNo, courseCode, facultyId, facilityName } });
    }
  }

  // Calendar: two holidays and a working Saturday that runs Monday's timetable.
  await call(admin, 'POST', '/admin/holidays', { body: { dates: ['2027-01-15'], label: 'Pongal' } });
  await call(admin, 'POST', '/admin/holidays', { body: { dates: ['2027-01-26'], label: 'Republic Day' } });
  await call(admin, 'POST', '/admin/special-days', { body: { date: '2027-01-09', followsDay: 1, label: 'Compensatory working day' } });

  // Academic bookings: by faculty, and extra classes by student reps (with course and faculty member).
  const book = (who, date, periodNo, facilityName, forClass) => call(who, 'POST', '/bookings', { body: { date, periodNo, facilityName, ...forClass } });
  await book('fac1', w[0], 7, 'KP105');
  await book('fac1', w[0], 7, 'P1');
  await book('fac3', w[1], 7, 'IT Lab');
  await book('fac2', w[1], 8, 'KP106');
  await book('fac4', w[3], 7, 'Seminar Hall B');
  await book('fac4', w[4], 5, 'P2');
  await book('rep1', w[0], 8, 'IT Lab', { courseCode: 'CS103L', facultyId: 'fac1' });
  await book('rep4', w[2], 6, 'KP103', { courseCode: 'CP502', facultyId: 'fac3' });

  // One freed class: the first of rep1's class on a coming working day.
  const { entries } = await call('rep1', 'GET', `/timetable?semesterId=${semester._id}`);
  const freed = entries.find((e) => e.day === dayOfWeek(w[1]));
  await call('rep2', 'POST', `/timetable/entries/${freed._id}/free`, { body: { date: w[1] } });

  // Events: booked directly by faculty, requested by CSEA; always with a PDF.
  const event = (who, facilityName, date, startTime, endTime, eventName) =>
    call(who, 'POST', '/event-bookings', { form: { facilityName, date, startTime, endTime, eventName } });
  const idOf = async (who, matches) => (await call(who, 'GET', '/requests')).find(matches)._id;
  const named = (eventName) => (r) => r.eventName === eventName;
  const decide = async (who, matches, status) => call(admin, 'POST', `/requests/${await idOf(who, matches)}/status`, { body: { status } });
  await event('csea2', 'Seminar Hall A', w[1], '11:00', '12:30', 'Coding Club Meetup'); // rejected by the next booking
  await event('fac1', 'Seminar Hall A', w[1], '10:00', '12:00', 'Guest Lecture on AI');
  await event('fac3', 'KP106', w[5], '13:30', '15:30', 'Project Review');
  await event('csea1', 'Seminar Hall A', w[2], '15:00', '16:30', 'Inter-class Quiz');
  await event('csea1', 'Seminar Hall B', w[4], '10:00', '12:00', 'CSEA Tech Talk');
  await event('csea1', 'KP106', w[2], '14:00', '15:00', 'CSEA General Meeting'); // these two compete
  await event('csea2', 'KP106', w[2], '14:30', '16:00', 'Volunteer Briefing');
  await event('csea2', 'CS Lab 2', w[4], '10:00', '11:00', 'Poster Session');
  await decide('csea1', named('Inter-class Quiz'), 'rejected');
  await decide('csea1', named('CSEA Tech Talk'), 'accepted');
  await call('csea2', 'POST', `/requests/${await idOf('csea2', named('Poster Session'))}/withdraw`);

  // Student reps request a hall for a class: one accepted for every week, one waiting for one date.
  const askHall = (who, body) => call(who, 'POST', '/class-requests', { body });
  await askHall('rep3', { semesterId: semester._id, day: 2, periodNo: 6, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'Seminar Hall A' });
  await decide('rep3', (r) => r.weekly, 'accepted');
  await askHall('rep4', { date: w[3], periodNo: 8, courseCode: 'CP501', facultyId: 'fac3', facilityName: 'Seminar Hall B' });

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
