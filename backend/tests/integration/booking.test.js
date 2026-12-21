/**
 * Phase 3 booking rules (docs/DECISIONS.md): one booking per slot even under concurrency, timetabled classes
 * occupy rooms, booking windows, campus time, per-faculty course groups, special Saturdays, admin overrides,
 * timetable/enrollment changes and user deletion.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import {
  startTestDatabase,
  clearDatabase,
  buildTestApp,
  createUser,
  cjsRequire,
  freezeTime,
  unfreezeTime,
} from '../helpers/testApp.js';

const Facility = cjsRequire('../../src/models/Facility');
const Weektable = cjsRequire('../../src/models/Weektable');
const Reservation = cjsRequire('../../src/models/Reservation');
const HolidayDay = cjsRequire('../../src/models/HolidayDay');
const HallRequest = cjsRequire('../../src/models/HallRequest');
const BookingHistory = cjsRequire('../../src/models/BookingHistory');
const { PERIOD_TIMES, ensureWeeks } = cjsRequire('../../src/services/schedule');
const campusTime = cjsRequire('../../src/lib/campusTime');

// Monday 21 Dec 2026, 08:00 IST. Wednesday is 23 Dec, Saturday 26 Dec.
const MONDAY_8AM = '2026-12-21T08:00:00+05:30';
const WED = '2026-12-23';

let stopDatabase;
let app;
const tokens = {};

beforeAll(async () => {
  stopDatabase = await startTestDatabase();
  freezeTime(MONDAY_8AM);
});
afterAll(async () => {
  unfreezeTime();
  await stopDatabase?.();
});

const as = (userId) => ({ Authorization: `Bearer ${tokens[userId]}` });

const passwords = {};

async function login(userId) {
  const res = await request(app).post('/api/login').send({ userId, password: passwords[userId] });
  tokens[userId] = res.body.token;
}

async function addUser(userId, role) {
  passwords[userId] = (await createUser({ userId, role })).password;
  await login(userId);
}

/** Move the clock; tokens issued earlier may have expired, so log the given users in again. */
async function travelTo(iso, userIds) {
  freezeTime(iso);
  for (const id of userIds) await login(id);
}

/** A 40-period timetable with the given classes: [{ day, periodNo, roomNo, courseCode }]. */
function timetable(classes) {
  const periods = [];
  for (let day = 1; day <= 5; day += 1) {
    for (let periodNo = 1; periodNo <= 8; periodNo += 1) {
      const c = classes.find((x) => x.day === day && x.periodNo === periodNo);
      periods.push({
        periodNo,
        day,
        free: !c,
        roomNo: c?.roomNo || '',
        lab: c?.lab || '',
        courseCode: c?.courseCode || '',
        staffName: c ? 'Staff' : '',
        ...PERIOD_TIMES[periodNo - 1],
      });
    }
  }
  return periods;
}

async function setTimetable(userId, classes) {
  return request(app).post('/api/timetable').set(as('admin1')).send({ userId, periods: timetable(classes) }).expect(200);
}

async function enroll(facultyId, courses) {
  await request(app)
    .post('/api/enrollment')
    .set(as('admin1'))
    .send({ facultyId, staffName: `Dr ${facultyId}`, courses })
    .expect(200);
}

async function weekPeriod(userId, periodId) {
  const wt = await Weektable.findOne({ userId, weekStart: campusTime.toStoredDate('2026-12-21') }).lean();
  return wt.periods.find((p) => p.periodId === periodId);
}

const bookByDate = (userId, body) =>
  request(app).post('/api/faculty/facilities/book').set(as(userId)).send({ type: 'room', ...body });

beforeEach(async () => {
  freezeTime(MONDAY_8AM);
  await clearDatabase();
  app = buildTestApp();
  await addUser('admin1', 'admin');
  for (const id of ['fac1', 'fac2', 'fac3']) await addUser(id, 'faculty');
  await addUser('sec1', 'secretary');
  for (const id of ['rep1', 'rep2']) await addUser(id, 'student_rep');
  for (const id of ['stu1', 'stu2']) await addUser(id, 'student');
  await Facility.create([
    { name: 'R101', type: 'room' },
    { name: 'R102', type: 'room' },
    { name: 'LAB1', type: 'lab' },
    { name: 'P1', type: 'projector' },
    { name: 'H1', type: 'hall' },
  ]);
  await ensureWeeks(campusTime.todayStr());
});

describe('one booking per slot', () => {
  it('lets exactly one of many concurrent bookings of the same slot succeed', async () => {
    const bookers = ['fac1', 'fac2', 'fac3', 'sec1', 'rep1', 'rep2'];
    const results = await Promise.all(bookers.map((id) => bookByDate(id, { date: WED, slot: 3, facility: 'R101' })));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409, 409, 409, 409, 409]);
    expect(await Reservation.countDocuments({ source: 'booking', facilityName: 'R101' })).toBe(1);
  });

  it('applies the same guarantee to the today’s-periods page', async () => {
    const results = await Promise.all(
      ['fac1', 'fac2', 'rep1'].map((id) => request(app).post('/api/book-room').set(as(id)).send({ periodId: '4-3', roomName: 'R102' })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it('treats a timetabled class as occupying its room', async () => {
    await setTimetable('fac1', [{ day: 3, periodNo: 2, roomNo: 'R101', courseCode: 'CS101' }]);
    const res = await bookByDate('fac2', { date: WED, slot: 1, facility: 'R101' });
    expect(res.status).toBe(409);
    const rooms = await request(app).get('/api/rooms?periodId=2-3').set(as('fac2'));
    expect(rooms.body.find((r) => r.name === 'R101').free).toBe(false);
    expect(rooms.body.find((r) => r.name === 'R102').free).toBe(true);
  });

  it('stops a user booking two rooms for the same period', async () => {
    await bookByDate('fac1', { date: WED, slot: 3, facility: 'R101' }).expect(200);
    const res = await bookByDate('fac1', { date: WED, slot: 3, facility: 'R102' });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already have a room/);
  });
});

describe('booking windows and campus time (Q4, Q15)', () => {
  it('limits Faculty and Secretary to 60 days and Student Reps to 7 days', async () => {
    // 60 days after 21 Dec 2026 is Friday 19 Feb 2027; the next working day is Monday 22 Feb.
    expect((await bookByDate('fac1', { date: '2027-02-19', slot: 0, facility: 'R101' })).status).toBe(200);
    const tooFar = await bookByDate('sec1', { date: '2027-02-22', slot: 0, facility: 'R101' });
    expect(tooFar.status).toBe(400);
    expect(tooFar.body.error).toMatch(/60 days/);

    expect((await bookByDate('rep1', { date: '2026-12-25', slot: 0, facility: 'R102' })).status).toBe(200);
    const repTooFar = await bookByDate('rep1', { date: '2026-12-28', slot: 0, facility: 'R102' });
    expect(repTooFar.status).toBe(400);
    expect(repTooFar.body.error).toMatch(/today and the next 6 days/);
  });

  it('only books periods that have not started (Q4b)', async () => {
    await travelTo('2026-12-23T10:00:00+05:30', ['fac1', 'fac2']); // Wednesday 10:00: periods 1–2 have started
    const started = await bookByDate('fac1', { date: WED, slot: 1, facility: 'R101' });
    expect(started.status).toBe(400);
    expect(started.body.error).toMatch(/already started/);
    expect((await bookByDate('fac1', { date: WED, slot: 2, facility: 'R101' })).status).toBe(200);
    const past = await request(app).post('/api/book-room').set(as('fac2')).send({ periodId: '5-1', roomName: 'R102' });
    expect(past.status).toBe(400);
    expect(past.body.error).toMatch(/past/);
  });

  it('decides "today" in IST, whatever the server clock zone', async () => {
    await travelTo('2026-12-22T19:00:00Z', ['fac1']); // 00:30 on Wednesday 23 Dec in IST, still Tuesday in UTC
    const tuesday = await bookByDate('fac1', { date: '2026-12-22', slot: 7, facility: 'R101' });
    expect(tuesday.status).toBe(400);
    expect((await bookByDate('fac1', { date: WED, slot: 0, facility: 'R101' })).status).toBe(200);
  });

  it('rejects holidays and non-working days', async () => {
    await HolidayDay.create({ date: '2026-12-25', label: 'Christmas' });
    const holiday = await bookByDate('fac1', { date: '2026-12-25', slot: 0, facility: 'R101' });
    expect(holiday.status).toBe(400);
    expect(holiday.body.error).toMatch(/Christmas/);
    expect((await bookByDate('fac1', { date: '2026-12-27', slot: 0, facility: 'R101' })).body.error).toMatch(/not a working day/);
    expect((await bookByDate('fac1', { date: '2026-12-26', slot: 0, facility: 'R101' })).status).toBe(400);
  });
});

describe('course groups are per faculty (Q7)', () => {
  beforeEach(async () => {
    // Two sections of CS101: fac1 teaches rep1 + stu1, fac2 teaches rep2 + stu2, both Wednesday period 2.
    await enroll('fac1', [{ courseCode: 'CS101', courseName: 'Intro', lab: false, studentReps: ['rep1'], students: ['stu1'] }]);
    await enroll('fac2', [{ courseCode: 'CS101', courseName: 'Intro', lab: false, studentReps: ['rep2'], students: ['stu2'] }]);
    await setTimetable('fac1', [{ day: 3, periodNo: 2, roomNo: 'R101', courseCode: 'CS101' }]);
    await setTimetable('fac2', [{ day: 3, periodNo: 2, roomNo: 'R102', courseCode: 'CS101' }]);
  });

  it('spreads a booking only to the booker’s own section', async () => {
    await request(app).post('/api/book-projector').set(as('rep1')).send({ periodId: '2-3', projectorName: 'P1' }).expect(200);
    expect((await weekPeriod('fac1', '2-3')).projector).toBe('P1');
    expect((await weekPeriod('stu1', '2-3')).projector).toBe('P1');
    expect((await weekPeriod('fac2', '2-3')).projector).toBe('');
    expect((await weekPeriod('stu2', '2-3')).projector).toBe('');
    expect((await weekPeriod('rep1', '2-3')).ownBookings).toEqual(['P1']);
    expect((await weekPeriod('stu1', '2-3')).ownBookings).toEqual([]);
  });

  it('shows each section its own classroom', async () => {
    expect((await weekPeriod('stu1', '2-3')).roomNo).toBe('R101');
    expect((await weekPeriod('stu2', '2-3')).roomNo).toBe('R102');
  });

  it('books an extra class for a chosen course and spreads it to that section', async () => {
    await request(app)
      .post('/api/book-room')
      .set(as('rep2'))
      .send({ periodId: '6-4', roomName: 'R101', courseCode: 'CS101' })
      .expect(200);
    expect((await weekPeriod('stu2', '6-4')).roomNo).toBe('R101');
    expect((await weekPeriod('fac2', '6-4')).courseCode).toBe('CS101');
    expect((await weekPeriod('stu1', '6-4')).roomNo).toBe('');
  });

  it('refuses a course the user is not part of', async () => {
    const res = await request(app).post('/api/book-room').set(as('rep1')).send({ periodId: '6-4', roomName: 'R101', courseCode: 'EE200' });
    expect(res.status).toBe(400);
  });
});

describe('special Saturdays follow their weekday (Q8)', () => {
  beforeEach(async () => {
    await setTimetable('fac1', [{ day: 3, periodNo: 2, roomNo: 'R101', courseCode: 'CS101' }]);
  });

  it('runs the followed weekday’s classes on the Saturday', async () => {
    await request(app).post('/api/admin/special-days').set(as('admin1')).send({ date: '2026-12-26', followsDay: 3 }).expect(200);
    expect((await bookByDate('fac2', { date: '2026-12-26', slot: 1, facility: 'R101' })).status).toBe(409);
    const usage = await request(app).get('/api/admin/usage-status?date=2026-12-26').set(as('fac2'));
    expect(usage.body.R101.usage).toMatchObject([{ periodNo: 2, bookedBy: 'fac1', source: 'timetable' }]);
    expect((await bookByDate('fac2', { date: '2026-12-26', slot: 1, facility: 'R102' })).status).toBe(200);
  });

  it('has no classes on a Saturday that follows no weekday, and removing it removes them', async () => {
    await request(app).post('/api/admin/special-days').set(as('admin1')).send({ date: '2026-12-26' }).expect(200);
    expect((await bookByDate('fac2', { date: '2026-12-26', slot: 1, facility: 'R101' })).status).toBe(200);
    expect((await bookByDate('fac3', { date: '2026-12-26', slot: 1, facility: 'R101' })).status).toBe(409);

    await request(app).post('/api/admin/special-days').set(as('admin1')).send({ date: '2026-12-26', followsDay: 3 }).expect(200);
    const removed = await request(app).delete('/api/admin/special-days/2026-12-26').set(as('admin1'));
    expect(removed.body.bookingsKept).toBe(1);
    expect(await Reservation.countDocuments({ source: 'timetable', date: '2026-12-26' })).toBe(0);
  });
});

describe('admin overrides and schedule changes', () => {
  beforeEach(async () => {
    await enroll('fac1', [{ courseCode: 'CS101', courseName: 'Intro', lab: false, studentReps: ['rep1'], students: ['stu1'] }]);
    await setTimetable('fac1', [{ day: 3, periodNo: 2, roomNo: 'R101', courseCode: 'CS101' }]);
  });

  it('lets an admin cancel a timetabled class for one date only', async () => {
    await request(app)
      .post('/api/admin/free-slot-period')
      .set(as('admin1'))
      .send({ facilityName: 'R101', date: WED, periodNo: 2 })
      .expect(200);
    expect((await weekPeriod('stu1', '2-3')).roomNo).toBe('');
    expect((await bookByDate('fac2', { date: WED, slot: 1, facility: 'R101' })).status).toBe(200);
    expect((await bookByDate('fac2', { date: '2026-12-30', slot: 1, facility: 'R101' })).status).toBe(409);
  });

  it('lets an admin release someone’s booking and records it in their history', async () => {
    await bookByDate('fac2', { date: WED, slot: 4, facility: 'R102' }).expect(200);
    await request(app)
      .post('/api/admin/free-slot-period')
      .set(as('admin1'))
      .send({ facilityName: 'R102', date: WED, periodNo: 5, userId: 'fac2' })
      .expect(200);
    expect(await Reservation.countDocuments({ source: 'booking' })).toBe(0);
    const history = await request(app).get('/api/booking-history').set(as('fac2'));
    expect(history.body.map((h) => h.facility.free)).toEqual([true, false]);
  });

  it('updates every member’s view when a timetable changes, and reports clashing bookings', async () => {
    await bookByDate('fac2', { date: '2026-12-24', slot: 0, facility: 'R102' }).expect(200);
    const res = await setTimetable('fac1', [{ day: 4, periodNo: 1, roomNo: 'R102', courseCode: 'CS101' }]);
    expect(res.body.conflicts).toEqual([{ facilityName: 'R102', date: '2026-12-24', periodNo: 1, bookedBy: 'fac2' }]);
    expect((await weekPeriod('stu1', '2-3')).roomNo).toBe(''); // the old class is gone
    expect((await weekPeriod('stu1', '1-4')).roomNo).toBe('R102');
  });

  it('updates a removed student’s view when the enrollment changes', async () => {
    expect((await weekPeriod('stu1', '2-3')).courseCode).toBe('CS101');
    await enroll('fac1', [{ courseCode: 'CS101', courseName: 'Intro', lab: false, studentReps: ['rep1'], students: [] }]);
    expect((await weekPeriod('stu1', '2-3')).courseCode).toBe('');
  });
});

describe('deleting a user (Q10)', () => {
  it('keeps their history, releases future bookings and withdraws future requests', async () => {
    await bookByDate('fac2', { date: WED, slot: 3, facility: 'R101' }).expect(200);
    await HallRequest.create([
      { userId: 'fac2', hallName: 'H1', date: '2027-01-05', startTime: '10:00', endTime: '11:00', eventName: 'Future', status: 'accepted' },
      { userId: 'fac2', hallName: 'H1', date: '2026-12-01', startTime: '10:00', endTime: '11:00', eventName: 'Past', status: 'accepted' },
    ]);

    await request(app).delete('/api/users/fac2').set(as('admin1')).expect(200);

    expect(await BookingHistory.countDocuments({ userIdText: 'fac2' })).toBe(1);
    const history = await request(app).get('/api/booking-history').set(as('admin1'));
    expect(history.body[0].userId.userId).toBe('fac2 (deleted)');
    expect((await bookByDate('fac1', { date: WED, slot: 3, facility: 'R101' })).status).toBe(200);
    const requests = await HallRequest.find().sort({ date: 1 }).lean();
    expect(requests.map((r) => r.status)).toEqual(['accepted', 'withdrawn']);
  });

  it('never rebuilds week views for a user who is already deleted', async () => {
    // Found by the live API check: deleting the faculty, then a rep who booked for that faculty's
    // course, rebuilt the course group's views, including the deleted faculty's.
    await enroll('fac1', [{ courseCode: 'CS1', courseName: 'C', lab: false, studentReps: ['rep1'], students: ['stu1'] }]);
    await bookByDate('rep1', { date: WED, slot: 5, facility: 'R101' }).expect(200);
    await request(app).post('/api/book-room').set(as('rep1')).send({ periodId: '4-3', roomName: 'R102', courseCode: 'CS1', facultyId: 'fac1' }).expect(200);

    await request(app).delete('/api/users/fac1').set(as('admin1')).expect(200);
    expect(await Weektable.countDocuments({ userId: 'fac1' })).toBe(0);
    await request(app).delete('/api/users/rep1').set(as('admin1')).expect(200);

    expect(await Weektable.countDocuments({ userId: { $in: ['fac1', 'rep1'] } })).toBe(0);
    expect(await Weektable.countDocuments({ userId: 'stu1' })).toBeGreaterThan(0);
  });
});
