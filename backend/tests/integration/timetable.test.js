/** Class timetables: who may edit them, clashes, freeing single dates and how they meet existing bookings. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createCampus, cjsRequire, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const TimetableEntry = cjsRequire('../../src/models/TimetableEntry');

const WED = '2026-12-23';
const NEXT_WED = '2026-12-30';

let stopDatabase;
let app;
let campus;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });
beforeEach(async () => {
  freezeTime('2026-12-21T08:00:00+05:30'); // Monday
  await clearDatabase();
  app = buildTestApp();
  campus = await createCampus(app, request);
});

const call = (userId, method, path, body) => {
  const req = request(app)[method](`/api${path}`).set(campus.as(userId));
  return body ? req.send(body) : req;
};
/** Wednesday period 4, DBMS by Dr. John Doe in R1, unless overridden. */
const add = (userId, fields) => call(userId, 'post', '/timetable/entries', {
  semesterId: campus.semester._id, day: 3, periodNo: 4, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R1', ...fields,
});
const free = (userId, id, date = WED) => call(userId, 'post', `/timetable/entries/${id}/free`, { date });
const restore = (userId, id, date = WED) => call(userId, 'post', `/timetable/entries/${id}/restore`, { date });
const book = (userId, fields) => call(userId, 'post', '/bookings', { date: WED, periodNo: 4, facilityName: 'R1', ...fields });
const added = async (userId, fields) => (await add(userId, fields).expect(201)).body;

describe('building a class timetable', () => {
  it('every rep of the class and the admin work on the same timetable', async () => {
    const { entry } = await added('repP1');
    expect(entry).toMatchObject({ courseName: 'DBMS', facultyName: 'Dr. John Doe', facilityType: 'room', classLabel: 'BE CSE · Year 2 · Batch P' });
    await call('repP2', 'put', `/timetable/entries/${entry._id}`, { courseCode: 'CS102', facultyId: 'fac2', facilityName: 'LAB1' }).expect(200);
    await added('admin1', { classKey: campus.classP, day: 1 });
    const seen = (await call('repP1', 'get', `/timetable?semesterId=${campus.semester._id}`).expect(200)).body;
    expect(seen.entries.map((e) => [e.day, e.courseCode, e.facilityName])).toEqual([[1, 'CS101', 'R1'], [3, 'CS102', 'LAB1']]);
    await call('repP1', 'delete', `/timetable/entries/${entry._id}`).expect(200);
    expect(await TimetableEntry.countDocuments()).toBe(1);
  });

  it('a rep cannot see or touch another class; a rep without a class is told why', async () => {
    const { entry } = await added('repP1');
    expect((await add('repQ1', { classKey: campus.classP, periodNo: 1 })).status).toBe(403);
    expect((await call('repQ1', 'get', `/timetable?semesterId=${campus.semester._id}&classKey=${encodeURIComponent(campus.classP)}`)).status).toBe(403);
    expect((await call('repQ1', 'put', `/timetable/entries/${entry._id}`, { courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R2' })).status).toBe(403);
    expect((await call('repQ1', 'delete', `/timetable/entries/${entry._id}`)).status).toBe(403);
    await cjsRequire('../../src/models/User').updateOne({ userId: 'repQ1' }, { classKey: '' });
    expect((await add('repQ1')).body.error).toMatch(/no class yet/);
  });

  it('refuses a room or faculty member another class already has, naming the class', async () => {
    await added('repP1');
    const room = await add('repQ1', { facultyId: 'fac2' }).expect(409);
    expect(room.body).toMatchObject({ code: 'TIMETABLE_CLASH' });
    expect(room.body.error).toBe('R1 is already taken in this period by BE CSE · Year 2 · Batch P (CS101)');
    const faculty = await add('repQ1', { facilityName: 'R2' }).expect(409);
    expect(faculty.body.error).toMatch(/^Dr\. John Doe is already taken/);
    await added('repQ1', { periodNo: 5 });
  });

  it('the database refuses clashes that arrive at the same moment', async () => {
    const results = await Promise.all([
      add('repP1'), add('repQ1', { facultyId: 'fac2' }), // same room
      add('repQ1', { facilityName: 'R2' }), // same faculty as the first
    ]);
    const entries = await TimetableEntry.find().lean();
    expect(results.filter((r) => r.status === 201)).toHaveLength(entries.length);
    expect(new Set(entries.map((e) => e.facilityName)).size).toBe(entries.length);
    expect(new Set(entries.map((e) => e.facultyId)).size).toBe(entries.length);
    expect(results.every((r) => [201, 409].includes(r.status))).toBe(true);
  });

  it('allows several entries in one period for electives, each freed on its own', async () => {
    const { entry: a } = await added('repP1');
    await added('repP1', { courseCode: 'CS102', facultyId: 'fac2', facilityName: 'R2' });
    await free('repP1', a._id).expect(200);
    await book('admin1').expect(201);
    expect((await book('admin1', { facilityName: 'R2' })).status).toBe(409);
  });

  it('accepts only listed courses, registered faculty and bookable rooms or labs, in a semester that has not ended', async () => {
    for (const bad of [{ courseCode: 'XX999' }, { facultyId: 'csea1' }, { facilityName: 'P1' }, { equipment: ['R2'] }, { equipment: ['P1', 'P1'] }, { day: 6 }, { periodNo: 9 }]) {
      expect((await add('repP1', bad)).status).toBe(400);
    }
    const old = await cjsRequire('../../src/models/Semester').create({ name: 'Old', startDate: '2026-07-01', endDate: '2026-11-30' });
    expect((await add('repP1', { semesterId: old._id })).body.error).toMatch(/has ended/);
  });

  it('the dropdown choices mark what is already used', async () => {
    const { entry } = await added('repP1');
    const path = `/timetable/options?semesterId=${campus.semester._id}&day=3&periodNo=4`;
    const options = (await call('repQ1', 'get', path).expect(200)).body;
    expect(options.courses.map((c) => c.code)).toEqual(['CS101', 'CS102']);
    expect(options.places).toEqual([
      { name: 'H1', type: 'hall', typeName: 'Seminar hall', kind: 'hall', capacity: 120, usedBy: null, pending: 0, closed: null },
      { name: 'LAB1', type: 'lab', typeName: 'Laboratory', kind: 'place', capacity: 30, usedBy: null, pending: 0, closed: null },
      { name: 'R1', type: 'room', typeName: 'Classroom', kind: 'place', capacity: 60, usedBy: 'BE CSE · Year 2 · Batch P', pending: 0, closed: null },
      { name: 'R2', type: 'room', typeName: 'Classroom', kind: 'place', capacity: 40, usedBy: null, pending: 0, closed: null },
    ]);
    expect(options.faculty).toEqual([
      { userId: 'fac2', name: 'Dr. Jane Roe', usedBy: null },
      { userId: 'fac1', name: 'Dr. John Doe', usedBy: 'BE CSE · Year 2 · Batch P' },
    ]);
    const own = (await call('repP1', 'get', `${path}&excludeId=${entry._id}`).expect(200)).body;
    expect(own.places.every((p) => p.usedBy === null)).toBe(true);
  });
});

describe('freeing one date', () => {
  it('opens the room on that date only, for the class’s reps, its faculty member and the admin', async () => {
    const { entry } = await added('repP1');
    for (const userId of ['repQ1', 'fac2']) expect((await free(userId, entry._id)).status).toBe(403);
    for (const userId of ['repP1', 'repP2', 'fac1', 'admin1']) {
      await free(userId, entry._id).expect(200);
      expect((await free(userId, entry._id)).status).toBe(409);
      await restore(userId, entry._id).expect(200);
    }
    await free('fac1', entry._id).expect(200);
    await book('admin1').expect(201);
    expect((await book('admin1', { date: NEXT_WED })).status).toBe(409);
  });

  it('cannot be restored once someone else booked the room', async () => {
    const { entry } = await added('repP1');
    await free('fac1', entry._id).expect(200);
    await book('admin1').expect(201);
    expect((await restore('repP1', entry._id)).body.error).toMatch(/booked by someone else/);
  });

  it('is only for dates the class takes place on and before it starts', async () => {
    const { entry } = await added('repP1');
    expect((await free('repP1', entry._id, '2026-12-24')).body.error).toMatch(/does not take place/);
    expect((await free('repP1', entry._id, '2027-05-05')).status).toBe(400);
    freezeTime('2026-12-23T11:30:00+05:30');
    const { token } = (await request(app).post('/api/login').send({ userId: 'repP1', password: 'Passw0rd!' })).body;
    const late = await request(app).post(`/api/timetable/entries/${entry._id}/free`).set('Authorization', `Bearer ${token}`).send({ date: WED });
    expect(late.body.error).toMatch(/already started/);
  });

  it('lists the upcoming dates with their state, skipping holidays', async () => {
    const { entry } = await added('repP1');
    await free('repP1', entry._id).expect(200);
    await call('admin1', 'post', '/admin/holidays', { dates: [NEXT_WED] }).expect(200);
    const dates = (await call('repP1', 'get', `/timetable/entries/${entry._id}/dates`).expect(200)).body;
    expect(dates.slice(0, 2)).toEqual([{ date: WED, status: 'freed' }, { date: '2027-01-06', status: 'on' }]);
    expect(dates.at(-1).date).toBe('2027-04-28');
  });
});

describe('a class added over existing bookings', () => {
  it('gives way on the booked dates, and gets the room back when the booking is freed', async () => {
    const { id } = (await book('admin1').expect(201)).body;
    const { entry, keptBookings } = await added('repP1');
    expect(keptBookings).toEqual([{ facilityName: 'R1', date: WED, startTime: '11:25', endTime: '12:15', bookedBy: 'admin1' }]);
    const today = async () => (await call('repP1', 'get', `/my-day?date=${WED}`)).body.items[0].status;
    expect(await today()).toBe('booked');
    await call('admin1', 'delete', `/bookings/${id}`).expect(200);
    expect(await today()).toBe('on');
    expect((await book('admin1')).status).toBe(409);
    expect(entry.facilityName).toBe('R1');
  });

  it('moving the class to another room gives it back the dates it had given way on', async () => {
    await book('admin1').expect(201);
    const { entry } = await added('repP1');
    const first = async () => (await call('repP1', 'get', `/timetable/entries/${entry._id}/dates`)).body[0];
    expect(await first()).toEqual({ date: WED, status: 'booked' });
    await call('repP1', 'put', `/timetable/entries/${entry._id}`, { courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R2' }).expect(200);
    expect(await first()).toEqual({ date: WED, status: 'on' });
  });

  it('extending the semester keeps bookings made on the added dates', async () => {
    const shorter = { name: 'Even 2026-27', startDate: '2026-12-14', endDate: '2026-12-25' };
    await call('admin1', 'put', `/semesters/${campus.semester._id}`, shorter).expect(200);
    await added('repP1');
    await book('admin1', { date: NEXT_WED }).expect(201);
    await call('admin1', 'put', `/semesters/${campus.semester._id}`, { ...shorter, endDate: '2027-04-30' }).expect(200);
    const { R1 } = (await call('admin1', 'get', `/admin/usage-status?date=${NEXT_WED}`)).body;
    expect(R1.usage.map((u) => u.kind)).toEqual(['booking']);
  });
});

describe('equipment in a weekly class', () => {
  it('is reserved with the room, clashes like one, and is released with the class', async () => {
    const { entry } = await added('repP1', { equipment: ['P1'] });
    const clash = await add('repQ1', { facultyId: 'fac2', facilityName: 'R2', equipment: ['P1'] }).expect(409);
    expect(clash.body.error).toBe('P1 is already taken in this period by BE CSE · Year 2 · Batch P (CS101)');
    expect((await book('fac2', { facilityName: 'P1' })).status).toBe(409);
    const day = (await call('admin1', 'get', `/admin/usage-status?date=${WED}`)).body;
    expect([day.R1.usage[0].courseCode, day.P1.usage[0].courseCode]).toEqual(['CS101', 'CS101']);
    await free('repP1', entry._id).expect(200);
    await book('fac2', { facilityName: 'P1' }).expect(201);
  });

  it('two classes without equipment never clash over it, and a booked projector does not cancel the class', async () => {
    await book('admin1', { facilityName: 'P1' }).expect(201);
    const { entry } = await added('repP1', { equipment: ['P1'] });
    await added('repQ1', { facultyId: 'fac2', facilityName: 'R2' });
    await added('repQ1', { facultyId: 'fac2', facilityName: 'R2', periodNo: 5 });
    await added('repP1', { facultyId: 'fac1', periodNo: 5 });
    expect((await call('repP1', 'get', `/timetable/entries/${entry._id}/dates`)).body[0].status).toBe('on');
  });
});

it('a rep cannot put a hall in the timetable; the admin can, and the rep keeps it when editing', async () => {
  expect((await add('repP1', { facilityName: 'H1' })).status).toBe(403);
  const { entry } = await added('admin1', { classKey: campus.classP, facilityName: 'H1' });
  const change = (facilityName) => call('repP1', 'put', `/timetable/entries/${entry._id}`, { courseCode: 'CS102', facultyId: 'fac2', facilityName });
  await change('H1').expect(200);
  await change('R1').expect(200);
  expect((await change('H1')).status).toBe(403);
});
