/** Booking rooms, labs and projectors (docs/DECISIONS.md Q3, Q4), who sees what, and calendar effects. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createCampus, cjsRequire, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const BookingHistory = cjsRequire('../../src/models/BookingHistory');
const FacilityRequest = cjsRequire('../../src/models/FacilityRequest');
const Reservation = cjsRequire('../../src/models/Reservation');

const MONDAY_8AM = '2026-12-21T08:00:00+05:30';
const WED = '2026-12-23';
const SAT = '2026-12-26';

let stopDatabase;
let app;
let campus;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });
beforeEach(async () => {
  freezeTime(MONDAY_8AM);
  await clearDatabase();
  app = buildTestApp();
  campus = await createCampus(app, request);
});

const call = (userId, method, path, body) => {
  const req = request(app)[method](`/api${path}`).set(campus.as(userId));
  return body ? req.send(body) : req;
};
const book = (userId, fields) => call(userId, 'post', '/bookings', { date: WED, periodNo: 4, facilityName: 'R1', courseCode: 'CS102', facultyId: userId === 'repQ1' ? 'fac1' : 'fac2', ...fields });
const addClass = (fields) => call('admin1', 'post', '/timetable/entries', {
  semesterId: campus.semester._id, classKey: campus.classP, day: 3, periodNo: 4, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R1', ...fields,
});
const usage = async (userId, date = WED) => (await call(userId, 'get', `/admin/usage-status?date=${date}`).expect(200)).body;

describe('one booking per slot', () => {
  it('lets exactly one of many concurrent bookings succeed', async () => {
    const results = await Promise.all(['fac1', 'fac2', 'admin1', 'repP1', 'repQ1'].map((id) => book(id)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await Reservation.countDocuments()).toBe(1);
  });

  it('a booking and a new class for the same room and time never both hold the room', async () => {
    const [booked, added] = await Promise.all([book('fac2'), addClass()]);
    expect(added.status).toBe(201);
    const { usage: rows } = (await usage('admin1')).R1;
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe(booked.status === 201 ? 'booking' : 'class');
  });

  it('treats a timetabled class as occupying its room', async () => {
    await addClass().expect(201);
    expect((await book('fac2')).status).toBe(409);
    await book('fac2', { periodNo: 5 }).expect(201);
  });
});

describe('course and class of a faculty or admin booking', () => {
  const plain = (userId, fields) => call(userId, 'post', '/bookings', { date: WED, periodNo: 4, facilityName: 'R1', ...fields });

  it('are optional, each on its own', async () => {
    await plain('fac1').expect(201);
    await plain('fac1', { periodNo: 5, courseCode: 'CS102' }).expect(201);
    await plain('fac1', { periodNo: 6, classKey: campus.classP }).expect(201);
    const rows = (await usage('admin1')).R1.usage;
    expect(rows.map((r) => [r.courseCode, r.classLabel])).toEqual([['', ''], ['CS102', ''], ['', 'BE CSE · Year 2 · Batch P']]);
  });

  it("show the booking to the class's reps, who are then busy but can't free it", async () => {
    const { id } = (await plain('admin1', { courseCode: 'CS102', classKey: campus.classP }).expect(201)).body;
    const [item] = (await call('repP1', 'get', `/my-day?date=${WED}`).expect(200)).body.items;
    expect(item).toMatchObject({ id, courseCode: 'CS102', mine: false, canFree: false });
    expect((await call('repQ1', 'get', `/my-day?date=${WED}`).expect(200)).body.items).toEqual([]);
    expect((await book('repP1', { facilityName: 'R2' })).body.error).toMatch(/Your class already has a room/);
    await call('repP1', 'delete', `/bookings/${id}`).expect(403);
  });

  it('must exist, and a rep cannot book for another class', async () => {
    expect((await plain('fac1', { courseCode: 'NOPE' })).body.error).toMatch(/not in the course list/);
    expect((await plain('fac1', { classKey: 'ffffffffffffffffffffffff|1|' })).body.error).toMatch(/class does not exist/);
    expect((await plain('fac1', { classKey: campus.classP.replace('|2|', '|6|') })).status).toBe(400);
    await book('repP1', { classKey: campus.classQ }).expect(201);
    expect((await Reservation.findOne().lean()).classKey).toBe(campus.classP);
  });

  it('keep the program from being deleted while a booking is coming up', async () => {
    const program = (await call('admin1', 'post', '/programs', { name: 'MCA', years: 2, batches: [] }).expect(201)).body;
    await plain('fac1', { date: '2026-12-21', classKey: `${program._id}|1|` }).expect(201);
    expect((await call('admin1', 'delete', `/programs/${program._id}`)).body.code).toBe('PROGRAM_IN_USE');
    freezeTime('2026-12-22T00:30:00+05:30');
    await call('admin1', 'delete', `/programs/${program._id}`).expect(200);
  });
});

describe('booking rules', () => {
  it('needs a bookable facility and a working day', async () => {
    expect((await book('fac1', { facilityName: 'NOPE' })).status).toBe(404);
    expect((await book('csea1')).status).toBe(403); // CSEA books for events only
    expect((await book('fac1', { date: SAT })).body.error).toMatch(/not a working day/);
    await call('admin1', 'post', '/admin/holidays', { dates: [WED], label: 'Off' }).expect(200);
    expect((await book('fac1')).body.error).toMatch(/holiday: Off/);
  });

  it('is for the future only, up to 60 days ahead or 7 days for student reps', async () => {
    expect((await book('fac1', { date: '2027-02-19' })).status).toBe(201);
    expect((await book('fac1', { date: '2027-02-22' })).body.error).toMatch(/at most 60 days/);
    expect((await book('repP1', { date: '2026-12-28' })).body.error).toMatch(/today and the next 6 days/);
    freezeTime('2026-12-21T09:00:00+05:30');
    expect((await book('fac1', { date: '2026-12-21', periodNo: 1 })).body.error).toMatch(/already started/);
    expect((await book('fac1', { date: '2026-12-18' })).body.error).toMatch(/in the past/);
  });

  it('allows one room or lab, and one projector, per person or class in a period', async () => {
    await book('repP1').expect(201);
    expect((await book('repP1', { facilityName: 'R2' })).status).toBe(409);
    expect((await book('repP2', { facilityName: 'R2' })).status).toBe(409); // same class
    await book('repQ1', { facilityName: 'R2' }).expect(201);
    await book('repP1', { facilityName: 'P1' }).expect(201);
  });

  it('counts a class as the faculty member’s and reps’ room for that period', async () => {
    await addClass().expect(201);
    for (const userId of ['fac1', 'repP2']) expect((await book(userId, { facilityName: 'R2' })).status).toBe(409);
    await book('fac2', { facilityName: 'R2' }).expect(201);
  });

  it('closes 5 minutes before the start, on the same day too, and freeing closes at the start', async () => {
    const today = '2026-12-21';
    const at = (clock) => freezeTime(`${today}T${clock}:00+05:30`);
    const p7 = (facilityName) => book('fac2', { date: today, periodNo: 7, facilityName }); // 15:00
    at('14:45');
    const { id } = (await p7('R1').expect(201)).body;
    await call('fac2', 'delete', `/bookings/${id}`).expect(200);
    at('14:55');
    const last = (await p7('R1').expect(201)).body.id;
    at('14:56');
    expect((await p7('R2')).body.error).toBe("Bookings close 5 minutes before the start (15:00). The server's time is 14:56.");
    const canFree = async () => (await usage('fac2', today)).R1.usage[0].canFree;
    expect(await canFree()).toBe(true);
    at('15:00');
    expect((await p7('R2')).body.error).toBe("The 15:00 slot has already started. The server's time is 15:00.");
    expect(await canFree()).toBe(false);
    expect((await call('fac2', 'delete', `/bookings/${last}`)).body.error).toMatch(/already started/);
  });

  it('lets the admin book any number of rooms, any time ahead, but never a taken slot', async () => {
    await book('admin1').expect(201);
    await book('admin1', { facilityName: 'R2' }).expect(201);
    await book('admin1', { date: '2027-12-22', periodNo: 1 }).expect(201);
    await addClass({ periodNo: 5 }).expect(201);
    expect((await book('admin1', { periodNo: 5 })).status).toBe(409);
    expect((await book('admin1', { date: SAT })).status).toBe(400);
    expect((await call('admin1', 'get', '/admin/available-week-dates')).body.at(-1)).toBe('2027-12-21');
  });
});

describe('freeing a booking (Q3)', () => {
  const only = () => Reservation.findOne().lean();

  it('is for the booker or an admin; fellow reps and others are refused', async () => {
    await book('repP1').expect(201);
    const { _id } = await only();
    for (const userId of ['repP2', 'fac1']) expect((await call(userId, 'delete', `/bookings/${_id}`)).status).toBe(403);
    await call('repP1', 'delete', `/bookings/${_id}`).expect(200);
    expect((await call('repP1', 'delete', `/bookings/${_id}`)).status).toBe(404);

    await book('fac2').expect(201);
    await call('admin1', 'delete', `/bookings/${(await only())._id}`).expect(200);
    expect(await Reservation.countDocuments()).toBe(0);
    const log = await BookingHistory.find().sort({ _id: 1 }).lean();
    expect(log.map((h) => [h.userIdText, h.facility.free])).toEqual([['repP1', false], ['repP1', true], ['fac2', false], ['fac2', true]]);
  });

  it('the usage view offers Free only to those who may: here the faculty member of the extra class and the admin', async () => {
    await book('repP1').expect(201);
    const canFree = async (userId) => (await usage(userId)).R1.usage[0].canFree;
    expect(await Promise.all(['fac1', 'fac2', 'csea1', 'admin1'].map(canFree))).toEqual([false, true, false, true]);
  });
});

describe('usage and my day', () => {
  it('names the class, course and faculty of a class, and the booker of a booking', async () => {
    await addClass().expect(201);
    await book('fac2', { facilityName: 'R2' }).expect(201);
    await FacilityRequest.create({ purpose: 'event', facilityType: 'hall', userId: 'fac1', facilityName: 'H1', date: WED, startTime: '10:00', endTime: '11:00', eventName: 'Talk', status: 'accepted' });
    const map = await usage('csea1');
    expect(map.R1.usage[0]).toMatchObject({ kind: 'class', courseCode: 'CS101', courseName: 'DBMS', bookedByName: 'Dr. John Doe', classLabel: 'BE CSE · Year 2 · Batch P' });
    expect(map.R2.usage[0]).toMatchObject({ kind: 'booking', bookedBy: 'fac2', bookedByName: 'Dr. Jane Roe' });
    expect(map.H1.usage[0]).toMatchObject({ kind: 'event', eventName: 'Talk', bookedBy: 'fac1', bookedByName: 'Dr. John Doe' });
    expect(JSON.stringify(map)).not.toMatch(/example\.test/);
  });

  it('shows the faculty member and every rep of the class their classes and shared bookings', async () => {
    await addClass().expect(201);
    await book('repP1', { periodNo: 6 }).expect(201);
    const day = async (userId) => (await call(userId, 'get', `/my-day?date=${WED}`).expect(200)).body.items.map((i) => `${i.kind}:${i.periodNo}`);
    expect(await day('repP1')).toEqual(['class:4', 'booking:6']);
    expect(await day('repP2')).toEqual(['class:4', 'booking:6']);
    expect(await day('fac1')).toEqual(['class:4']);
    expect(await day('repQ1')).toEqual([]);
  });
});

describe('my day on any date', () => {
  const day = (userId, date) => call(userId, 'get', `/my-day?date=${date}`);

  it('shows the timetable of whatever date is asked for, past or future', async () => {
    await addClass().expect(201);
    for (const [date, count] of [['2026-12-16', 1], [WED, 1], ['2026-12-24', 0], ['2027-03-03', 1], ['2027-05-05', 0]]) {
      expect((await day('repP1', date).expect(200)).body.items).toHaveLength(count);
    }
    expect((await day('repP1', '2026-12-16')).body.items[0].canFree).toBe(false);
    expect((await day('repP1', SAT)).body.workingDay).toBe(false);
  });
});

describe('calendar', () => {
  it('a special Saturday runs the timetable of the weekday it follows', async () => {
    await addClass().expect(201);
    expect((await usage('admin1', SAT)).R1).toBeUndefined();
    await call('admin1', 'post', '/admin/special-days', { date: SAT, followsDay: 3 }).expect(200);
    expect((await usage('admin1', SAT)).R1.usage[0].kind).toBe('class');
    expect((await book('fac2', { date: SAT })).status).toBe(409);
    await book('fac2', { date: SAT, facilityName: 'R2' }).expect(201);
    expect((await call('admin1', 'delete', `/admin/special-days/${SAT}`).expect(200)).body.bookingsKept).toBe(1);
  });

  it('classes do not take place on holidays or outside the semester', async () => {
    await addClass().expect(201);
    await call('admin1', 'post', '/admin/holidays', { dates: [WED] }).expect(200);
    expect(await usage('admin1')).toEqual({});
    expect((await usage('admin1', '2027-04-28')).R1).toBeDefined();
    expect(await usage('admin1', '2027-05-05')).toEqual({});
  });

  it('offers weekdays and special Saturdays until the end of the semester, without holidays', async () => {
    await call('admin1', 'post', '/admin/holidays', { dates: [WED] }).expect(200);
    await call('admin1', 'post', '/admin/special-days', { date: SAT }).expect(200);
    const dates = (await call('fac2', 'get', '/admin/available-week-dates').expect(200)).body;
    expect(dates.slice(0, 5)).toEqual(['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-25', SAT]);
    expect(dates.at(-1)).toBe('2027-04-30');
  });
});

describe('extra classes of student reps', () => {
  it('name the course and faculty member, who must be free, sees it and may free it', async () => {
    expect((await book('repP1', { courseCode: undefined })).body.error).toMatch(/course and the faculty/);
    expect((await book('repP1', { courseCode: 'XX9' })).status).toBe(400);
    const { id } = (await book('repP1').expect(201)).body;
    expect((await book('repQ1', { facilityName: 'R2', facultyId: 'fac2' })).body.error).toMatch(/faculty member already has/);
    expect((await book('fac2', { facilityName: 'R2' })).status).toBe(409);
    const mine = (await call('repP2', 'get', '/my-bookings').expect(200)).body;
    expect(mine).toMatchObject([{ facilityName: 'R1', date: WED, periodNo: 4, courseCode: 'CS102', courseName: 'Networks', facultyName: 'Dr. Jane Roe', canFree: false }]);
    expect((await call('fac2', 'get', '/my-bookings')).body[0]).toMatchObject({ canFree: true, bookedBy: 'repP1' });
    await call('fac2', 'delete', `/bookings/${id}`).expect(200);
  });

  it('the choices for a date mark used rooms and busy faculty and count pending requests', async () => {
    await addClass().expect(201);
    const pending = { purpose: 'event', facilityType: 'room', userId: 'csea1', facilityName: 'R2', date: WED, eventName: 'T', status: 'pending' };
    await FacilityRequest.create([{ ...pending, startTime: '12:00', endTime: '13:00' }, { ...pending, startTime: '12:15', endTime: '13:00' }]);
    const options = (await call('repQ1', 'get', `/timetable/options?date=${WED}&periodNo=4`).expect(200)).body;
    const place = (name) => options.places.find((p) => p.name === name);
    expect(place('R1')).toMatchObject({ usedBy: 'BE CSE · Year 2 · Batch P', pending: 0 });
    expect(place('R2')).toMatchObject({ usedBy: null, pending: 1 }); // the second one starts when the period ends
    expect(place('H1').kind).toBe('hall');
    expect(options.equipment.map((e) => e.name)).toEqual(['P1']);
    expect(options.faculty.map((f) => [f.userId, f.usedBy])).toEqual([['fac2', null], ['fac1', 'busy in this period']]);
  });
});

it('faculty and the admin book halls for classes by period; reps are sent to the request', async () => {
  await book('fac1', { facilityName: 'H1' }).expect(201);
  await book('admin1', { facilityName: 'H1', periodNo: 5 }).expect(201);
  const refused = await book('repP1', { facilityName: 'H1', periodNo: 6 });
  expect(refused.status).toBe(403);
  expect(refused.body.error).toMatch(/Send a request/);
});

it('identity comes from the token, whatever userId is sent', async () => {
  await book('fac2', { userId: 'fac1', bookedBy: 'fac1' }).expect(201);
  expect((await Reservation.findOne()).bookedBy).toBe('fac2');
});
