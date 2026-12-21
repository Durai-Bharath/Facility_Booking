/**
 * Phase 2 security behaviour: identity comes from the token, users free only their own bookings,
 * non-admins see only their own data, accounts are re-checked on every request, and input is validated.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import {
  startTestDatabase,
  clearDatabase,
  buildTestApp,
  createRoleUsers,
  createUser,
  cjsRequire,
  ensureWeektablesForAllUsers,
  freezeTime,
  unfreezeTime,
} from '../helpers/testApp.js';

const Weektable = cjsRequire('../../src/models/Weektable');
const Facility = cjsRequire('../../src/models/Facility');
const HallRequest = cjsRequire('../../src/models/HallRequest');
const AuditoriumRequest = cjsRequire('../../src/models/AuditoriumRequest');
const User = cjsRequire('../../src/models/User');
const { PERIOD_TIMES } = cjsRequire('../../src/services/schedule');
const campusTime = cjsRequire('../../src/lib/campusTime');
const currentWeekStart = () => campusTime.toStoredDate(campusTime.currentMonday());

const PDF = Buffer.from('%PDF-1.4\n%EOF\n');
// Monday 21 Dec 2026, 08:00 IST. PERIOD is period 2 on Wednesday 23 Dec, still in the future.
const NOW = '2026-12-21T08:00:00+05:30';
const PERIOD = '2-3';

let stopDatabase;
let app;
let tokens;

beforeAll(async () => {
  stopDatabase = await startTestDatabase();
  freezeTime(NOW);
});
afterAll(async () => {
  unfreezeTime();
  await stopDatabase?.();
});
beforeEach(async () => {
  await clearDatabase();
  app = buildTestApp();
  ({ tokens } = await createRoleUsers(app, request));
  await Facility.create([
    { name: 'R101', type: 'room' },
    { name: 'R102', type: 'room' },
    { name: 'LAB1', type: 'lab' },
    { name: 'P1', type: 'projector' },
    { name: 'H1', type: 'hall' },
    { name: 'Main', type: 'auditorium' },
    { name: 'CLOSED', type: 'room', bookable: false },
  ]);
});

const as = (role) => ({ Authorization: `Bearer ${tokens[role]}` });

async function periodOf(userId, periodId = PERIOD) {
  const wt = await Weektable.findOne({ userId, weekStart: currentWeekStart() });
  return wt.periods.find((p) => p.periodId === periodId);
}

/** Give faculty1 a timetable with class CS101 in R101 at PERIOD, and enrol studentrep1 in CS101. */
async function setUpClass() {
  const periods = [];
  for (let day = 1; day <= 5; day += 1) {
    for (let periodNo = 1; periodNo <= 8; periodNo += 1) {
      const isClass = `${periodNo}-${day}` === PERIOD;
      periods.push({
        periodNo,
        day,
        free: !isClass,
        roomNo: isClass ? 'R101' : '',
        courseCode: isClass ? 'CS101' : '',
        staffName: isClass ? 'Dr F' : '',
        lab: '',
        startTime: PERIOD_TIMES[periodNo - 1].startTime,
        endTime: PERIOD_TIMES[periodNo - 1].endTime,
      });
    }
  }
  await request(app)
    .post('/api/enrollment')
    .set(as('admin'))
    .send({ facultyId: 'faculty1', staffName: 'Dr F', courses: [{ courseCode: 'CS101', courseName: 'Intro', lab: false, studentReps: ['studentrep1'] }] })
    .expect(200);
  await request(app).post('/api/timetable').set(as('admin')).send({ userId: 'faculty1', periods }).expect(200);
}

describe('identity comes from the token, not the request', () => {
  it('books into the caller’s own timetable even when another userId is sent', async () => {
    const res = await request(app)
      .post('/api/book-room')
      .set(as('student_rep'))
      .send({ userId: 'faculty1', periodId: PERIOD, roomName: 'R102' });
    expect(res.status).toBe(200);
    expect((await periodOf('studentrep1')).roomNo).toBe('R102');
    expect((await periodOf('faculty1')).roomNo).toBe('');
  });

  it('date-based booking is recorded for the caller', async () => {
    const res = await request(app)
      .post('/api/faculty/facilities/book')
      .set(as('secretary'))
      .send({ userId: 'faculty1', date: '2026-12-23', slot: 1, facility: 'R102', type: 'room' });
    expect(res.status).toBe(200);
    const history = await request(app).get('/api/booking-history').set(as('secretary'));
    expect(history.body).toHaveLength(1);
    expect(history.body[0].userId.userId).toBe('secretary1');
  });

  it('hall and auditorium requests are filed under the caller', async () => {
    await request(app)
      .post('/api/hall-request')
      .set(as('faculty'))
      .field({ userId: 'secretary1', hallName: 'H1', date: '2027-01-05', startTime: '10:00', endTime: '11:00', eventName: 'Talk' })
      .attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' })
      .expect(200);
    await request(app)
      .post('/api/audi-request')
      .set(as('secretary'))
      .field({ userId: 'faculty1', venue: 'Main', date: '2027-01-05', startTime: '10:00', endTime: '12:00', eventName: 'Fest' })
      .attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' })
      .expect(200);
    expect((await HallRequest.findOne()).userId).toBe('faculty1');
    expect((await AuditoriumRequest.findOne()).userId).toBe('secretary1');
  });
});

describe('booking rules', () => {
  it('rejects a facility that does not exist or is not bookable', async () => {
    for (const roomName of ['NOPE', 'CLOSED']) {
      const res = await request(app).post('/api/book-room').set(as('faculty')).send({ periodId: PERIOD, roomName });
      expect(res.status).toBe(404);
    }
  });

  it('does not overwrite a timetabled class room', async () => {
    await setUpClass();
    const res = await request(app).post('/api/book-room').set(as('faculty')).send({ periodId: PERIOD, roomName: 'R102' });
    expect(res.status).toBe(409);
    expect((await periodOf('faculty1')).roomNo).toBe('R101');
  });
});

describe('Free releases only bookings the user made (Q3)', () => {
  it('lets a user free their own booking', async () => {
    await request(app).post('/api/book-room').set(as('faculty')).send({ periodId: PERIOD, roomName: 'R102' }).expect(200);
    const res = await request(app).post(`/api/free-period/${PERIOD}`).set(as('faculty'));
    expect(res.status).toBe(200);
    expect(res.body.freed).toEqual([{ name: 'R102', type: 'room' }]);
    const period = await periodOf('faculty1');
    expect(period.roomNo).toBe('');
    expect(period.free).toBe(true);
  });

  it('refuses to free a timetabled class', async () => {
    await setUpClass();
    const res = await request(app).post(`/api/free-period/${PERIOD}`).set(as('faculty'));
    expect(res.status).toBe(403);
    expect((await periodOf('faculty1')).roomNo).toBe('R101');
  });

  it('frees only the projector the user added to a class, keeping the class room', async () => {
    await setUpClass();
    await request(app).post('/api/book-projector').set(as('faculty')).send({ periodId: PERIOD, projectorName: 'P1' }).expect(200);
    const res = await request(app).post(`/api/free-period/${PERIOD}`).set(as('faculty'));
    expect(res.status).toBe(200);
    expect(res.body.freed).toEqual([{ name: 'P1', type: 'projector' }]);
    const period = await periodOf('faculty1');
    expect(period.projector).toBe('');
    expect(period.roomNo).toBe('R101');
    expect(period.free).toBe(false);
  });

  it('refuses to free a booking another member of the course made', async () => {
    await setUpClass();
    // The rep books a projector for CS101; it propagates to the faculty's timetable.
    await request(app).post('/api/book-projector').set(as('student_rep')).send({ periodId: PERIOD, projectorName: 'P1' }).expect(200);
    expect((await periodOf('faculty1')).projector).toBe('P1');

    expect((await request(app).post(`/api/free-period/${PERIOD}`).set(as('faculty'))).status).toBe(403);
    expect((await request(app).post(`/api/free-period/${PERIOD}`).set(as('student_rep'))).status).toBe(200);
    expect((await periodOf('faculty1')).projector).toBe('');
  });

  it('reports when there is nothing to free', async () => {
    const res = await request(app).post(`/api/free-period/${PERIOD}`).set(as('faculty'));
    expect(res.status).toBe(400);
  });
});

describe('non-admins only see their own data (Q5)', () => {
  beforeEach(async () => {
    await createUser({ userId: 'faculty2', role: 'faculty' });
    await HallRequest.create([
      { userId: 'faculty1', hallName: 'H1', date: '2027-01-05', startTime: '09:00', endTime: '10:00', eventName: 'Mine', status: 'accepted', pdf: { data: PDF, contentType: 'application/pdf' } },
      { userId: 'faculty2', hallName: 'H1', date: '2027-01-05', startTime: '11:00', endTime: '12:00', eventName: 'Theirs', status: 'accepted', pdf: { data: PDF, contentType: 'application/pdf' } },
    ]);
  });

  it('hall request lists are limited to the caller, whatever userId is asked for', async () => {
    const res = await request(app).get('/api/hall-requests?userId=faculty2').set(as('faculty'));
    expect(res.body.map((r) => r.eventName)).toEqual(['Mine']);
    const admin = await request(app).get('/api/hall-requests').set(as('admin'));
    expect(admin.body).toHaveLength(2);
  });

  it('hall request search is limited to the caller for non-admins', async () => {
    const res = await request(app).get('/api/hall-requests/filter?hallName=H1').set(as('faculty'));
    expect(res.body.map((r) => r.userId)).toEqual(['faculty1']);
  });

  it('hall availability shows who booked but never the supporting documents', async () => {
    const res = await request(app).get('/api/hall-requests/slots?hallName=H1&date=2027-01-05').set(as('student_rep'));
    expect(res.body).toHaveLength(2);
    expect(res.body.every((r) => r.pdf === undefined)).toBe(true);
    expect(res.body.map((r) => r.userId).sort()).toEqual(['faculty1', 'faculty2']);
  });

  it('user profiles (with email) are visible only to the user and admins', async () => {
    expect((await request(app).get('/api/users/faculty2').set(as('faculty'))).status).toBe(403);
    const self = await request(app).get('/api/users/faculty1').set(as('faculty'));
    expect(self.status).toBe(200);
    expect(self.body.email).toBe('faculty1@example.test');
    expect((await request(app).get('/api/users/faculty2').set(as('admin'))).body.email).toBe('faculty2@example.test');
  });

  it('booking history is limited to the caller for non-admins', async () => {
    await request(app).post('/api/book-room').set(as('faculty')).send({ periodId: PERIOD, roomName: 'R101' }).expect(200);
    await request(app).post('/api/book-room').set(as('student_rep')).send({ periodId: PERIOD, roomName: 'R102' }).expect(200);
    const mine = await request(app).get('/api/booking-history').set(as('faculty'));
    expect(mine.body.map((h) => h.facility.name)).toEqual(['R101']);
    expect((await request(app).get('/api/booking-history').set(as('admin'))).body).toHaveLength(2);
  });

  it('week periods and courses are the caller’s own even if another userId is requested', async () => {
    const res = await request(app).get('/api/weekperiod-details?userId=faculty1').set(as('student'));
    expect(res.status).toBe(200);
    await setUpClass();
    const courses = await request(app).get('/api/enrollment/courses?userId=faculty1').set(as('student'));
    expect(courses.body).toEqual([]);
    const repCourses = await request(app).get('/api/enrollment/courses').set(as('student_rep'));
    expect(repCourses.body.map((c) => c.courseCode)).toEqual(['CS101']);
  });
});

describe('accounts are re-checked on every request', () => {
  it('a deleted user’s token stops working immediately', async () => {
    await User.deleteOne({ userId: 'faculty1' });
    const res = await request(app).get('/api/allFacilities').set(as('faculty'));
    expect(res.status).toBe(401);
  });

  it('a role change takes effect without logging in again', async () => {
    await User.updateOne({ userId: 'faculty1' }, { role: 'student' });
    const res = await request(app).post('/api/book-room').set(as('faculty')).send({ periodId: PERIOD, roomName: 'R102' });
    expect(res.status).toBe(403);
  });
});

describe('input validation', () => {
  it('rejects query operators smuggled into the login body', async () => {
    const res = await request(app).post('/api/login').send({ userId: { $ne: null }, password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 with a readable message instead of a 500 for a missing body', async () => {
    const res = await request(app).post('/api/book-room').set(as('faculty'));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('periodId is required');
  });

  it.each([
    ['periodId', { periodId: '9-9', roomName: 'R101' }, /periodId must look like/],
    ['roomName', { periodId: PERIOD, roomName: '   ' }, /roomName is required/],
  ])('validates %s on room booking', async (_field, body, message) => {
    const res = await request(app).post('/api/book-room').set(as('faculty')).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(message);
  });

  it('validates dates, slots and facility types on date-based booking', async () => {
    const bad = [
      { date: '2026-02-30', slot: 0, facility: 'R101', type: 'room' },
      { date: '2026-12-23', slot: 8, facility: 'R101', type: 'room' },
      { date: '2026-12-23', slot: 0, facility: 'R101', type: 'spaceship' },
    ];
    for (const body of bad) {
      expect((await request(app).post('/api/faculty/facilities/book').set(as('faculty')).send(body)).status).toBe(400);
    }
  });

  it('rejects a hall request whose end is not after its start, and unknown halls', async () => {
    const send = (fields) =>
      request(app)
        .post('/api/hall-request')
        .set(as('faculty'))
        .field({ hallName: 'H1', date: '2027-01-05', startTime: '15:00', endTime: '09:00', eventName: 'X', ...fields })
        .attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
    const backwards = await send({});
    expect(backwards.status).toBe(400);
    expect(backwards.body.error).toBe('endTime must be after the start time');
    expect((await send({ hallName: 'Nowhere', startTime: '09:00', endTime: '10:00' })).status).toBe(404);
  });

  it('treats regex characters in searches literally', async () => {
    const res = await request(app).get('/api/booking-history?facilityName=(').set(as('admin'));
    expect(res.status).toBe(200);
  });

  it('requires each timetable slot exactly once', async () => {
    const periods = Array.from({ length: 40 }, () => ({ periodNo: 1, day: 1, startTime: '08:30', endTime: '09:20' }));
    const res = await request(app).post('/api/timetable').set(as('admin')).send({ userId: 'faculty1', periods });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/exactly once/);
  });

  it('bulk registration reports invalid and duplicate rows individually', async () => {
    const res = await request(app)
      .post('/api/register/bulk')
      .set(as('admin'))
      .send({
        users: [
          { userId: 'new1', password: 'p', role: 'student', email: 'n1@example.test' },
          { userId: 'new1', password: 'p', role: 'student', email: 'n1b@example.test' },
          { userId: 'new2', password: 'p', role: 'student', email: 'not-an-email' },
          { userId: 'new3', password: 'p', role: 'wizard', email: 'n3@example.test' },
          { userId: 'faculty1', password: 'p', role: 'faculty', email: 'f@example.test' },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.created).toEqual(['new1']);
    expect(res.body.failed.map((f) => f.userId)).toEqual(['new1', 'new2', 'new3', 'faculty1']);
    expect(res.body.failed[1].reason).toMatch(/email/);
  });

  it('caps how far ahead weektables can be generated', async () => {
    const res = await request(app).post('/api/admin/generate-weektables').set(as('admin')).send({ tillDate: '2099-01-01' });
    expect(res.status).toBe(400);
  });

  it('returns 409 when registering an existing user id', async () => {
    const res = await request(app)
      .post('/api/register')
      .set(as('admin'))
      .send({ userId: 'faculty1', password: 'p', role: 'faculty', email: 'x@example.test' });
    expect(res.status).toBe(409);
  });
});

// Weektables are created by createRoleUsers; make sure the helper stays honest.
it('test setup creates weektables for every user', async () => {
  await ensureWeektablesForAllUsers();
  expect(await Weektable.countDocuments({ weekStart: currentWeekStart() })).toBeGreaterThanOrEqual(5);
});

describe('query operators never reach the database (audit H4)', () => {
  it('a login with {"$ne": null} instead of strings is a validation error, not a match', async () => {
    const res = await request(app).post('/api/login').send({ userId: { $ne: null }, password: { $ne: null } }).expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.token).toBeUndefined();
  });

  it('operators in query strings and other bodies are refused too', async () => {
    // Express 5 parses query strings flat: "status[$ne]" is just an unknown key, which validation drops.
    const flat = await request(app).get('/api/hall-requests?status[$ne]=x').set(as('admin')).expect(200);
    const unfiltered = await request(app).get('/api/hall-requests').set(as('admin')).expect(200);
    expect(flat.body).toEqual(unfiltered.body);
    await request(app).post('/api/book-room').set(as('faculty')).send({ periodId: { $gt: '' }, roomName: 'KP101' }).expect(400);
    await request(app).post('/api/users/bulk-delete').set(as('admin')).send({ userIds: [{ $ne: 'admin' }] }).expect(400);
    expect(await User.countDocuments()).toBeGreaterThan(1);
  });
});
