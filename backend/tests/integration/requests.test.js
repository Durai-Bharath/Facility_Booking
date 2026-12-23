/**
 * Event bookings and requests (docs/DECISIONS.md): who books directly, who needs a PDF or approval, overlaps with
 * classes and period bookings, atomic acceptance, class requests for halls, and withdrawal.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createCampus, cjsRequire, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const FacilityRequest = cjsRequire('../../src/models/FacilityRequest');
const Reservation = cjsRequire('../../src/models/Reservation');
const TimetableEntry = cjsRequire('../../src/models/TimetableEntry');

const NOW = '2026-12-21T08:00:00+05:30'; // Monday
const WED = '2026-12-23';
const PDF = Buffer.from('%PDF-1.4\n%EOF\n');

let stopDatabase;
let app;
let campus;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });
beforeEach(async () => {
  freezeTime(NOW);
  await clearDatabase();
  app = buildTestApp();
  campus = await createCampus(app, request);
});

const call = (userId, method, path, body) => {
  const req = request(app)[method](`/api${path}`).set(campus.as(userId));
  return body ? req.send(body) : req;
};
const FIELDS = { facilityName: 'H1', date: WED, startTime: '10:00', endTime: '11:00', eventName: 'Talk' };
const withoutPdf = (userId, fields) => call(userId, 'post', '/event-bookings').field({ ...FIELDS, ...fields });
const event = (userId, fields) => withoutPdf(userId, fields).attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
const setStatus = (id, status) => call('admin1', 'post', `/requests/${id}/status`, { status });
const withdraw = (id, userId) => call(userId, 'post', `/requests/${id}/withdraw`);
const statuses = async () => (await FacilityRequest.find().sort({ startTime: 1, bookedAt: 1 }).lean()).map((r) => r.status);
const book = (userId, fields) => call(userId, 'post', '/bookings', { date: WED, periodNo: 4, facilityName: 'R1', ...fields });
const addClass = (fields) => call('admin1', 'post', '/timetable/entries', {
  semesterId: campus.semester._id, classKey: campus.classP, day: 3, periodNo: 4, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R1', ...fields,
});
const pendingOf = async (facilityName, date = WED) => (await call('fac1', 'get', `/admin/usage-status?date=${date}`)).body[facilityName]?.pending ?? [];

/** n pending CSEA requests of two hours each: 10–12, 11–13, … */
async function pendingEvents(n) {
  for (let i = 0; i < n; i += 1) await event('csea1', { startTime: `1${i}:00`, endTime: `1${i + 2}:00` }).expect(201);
  return FacilityRequest.find().sort({ startTime: 1 }).lean();
}

describe('booking any facility for an event', () => {
  it.each(['R1', 'LAB1', 'P1', 'H1'])('%s: faculty book at once with a PDF, CSEA waits for the admin', async (facilityName) => {
    expect((await event('fac1', { facilityName }).expect(201)).body.status).toBe('accepted');
    expect((await event('csea1', { facilityName, startTime: '12:00', endTime: '13:00' }).expect(201)).body.status).toBe('pending');
    for (const userId of ['fac1', 'csea1']) {
      const refused = await withoutPdf(userId, { facilityName, startTime: '15:00', endTime: '16:00' });
      expect(refused.status).toBe(400);
      expect(refused.body.error).toMatch(/PDF is required/);
    }
  });

  it('student reps cannot; the admin can, without a PDF or a limit on how far ahead', async () => {
    expect((await event('repP1')).status).toBe(403);
    expect((await withoutPdf('admin1', { date: '2027-06-01' }).expect(201)).body.status).toBe('accepted');
    expect((await event('fac1', { facilityName: 'NOPE' })).status).toBe(404);
  });

  it('60 days ahead at most, never in the past or on a holiday', async () => {
    expect((await event('fac1', { date: '2027-02-19' })).status).toBe(201);
    expect((await event('fac1', { date: '2027-02-22' })).status).toBe(400);
    expect((await event('fac1', { date: '2026-12-21', startTime: '07:00', endTime: '08:30' })).body.error).toMatch(/already started/);
    await call('admin1', 'post', '/admin/holidays', { dates: ['2026-12-25'], label: 'Christmas' }).expect(200);
    expect((await event('fac1', { date: '2026-12-25' })).body.error).toMatch(/holiday: Christmas/);
  });
});

describe('events, classes and period bookings share the facilities', () => {
  it('an event cannot overlap a class or a booking, even by a minute, but may touch it', async () => {
    await addClass().expect(201); // P4, 11:25–12:15
    await book('fac2', { periodNo: 5 }).expect(201); // 13:10–14:00
    const at = (startTime, endTime) => event('fac1', { facilityName: 'R1', startTime, endTime });
    expect((await at('11:00', '11:26')).status).toBe(409);
    expect((await at('13:59', '14:30')).status).toBe(409);
    expect((await event('csea1', { facilityName: 'R1', startTime: '12:00', endTime: '13:00' })).status).toBe(409);
    await at('12:15', '13:10').expect(201);
  });

  it('an event blocks every period it touches, and frees them when withdrawn', async () => {
    const { id } = (await event('fac1', { facilityName: 'R1', startTime: '10:00', endTime: '11:30' }).expect(201)).body;
    for (const periodNo of [2, 3, 4]) expect((await book('fac2', { periodNo })).status).toBe(409);
    await book('fac2', { periodNo: 5 }).expect(201);
    await withdraw(id, 'fac1').expect(200);
    await book('fac2', { periodNo: 3 }).expect(201);
  });

  it('a class added over an event gives way on that date only, until the event is withdrawn', async () => {
    const { id } = (await event('fac2', { facilityName: 'R1', startTime: '11:00', endTime: '12:00' }).expect(201)).body;
    const { entry, keptBookings } = (await addClass().expect(201)).body;
    expect(keptBookings).toEqual([{ facilityName: 'R1', date: WED, bookedBy: 'fac2', startTime: '11:00', endTime: '12:00' }]);
    const dates = async () => (await call('repP1', 'get', `/timetable/entries/${entry._id}/dates`)).body.slice(0, 2).map((d) => d.status);
    expect(await dates()).toEqual(['booked', 'on']);
    await setStatus(id, 'withdrawn').expect(200);
    expect(await dates()).toEqual(['on', 'on']);
  });

  it('an event and a period booking at the same moment never both succeed', async () => {
    const results = await Promise.all([event('fac1', { facilityName: 'R1', startTime: '11:00', endTime: '12:00' }), book('fac2'), event('fac2', { facilityName: 'R1', startTime: '11:30', endTime: '12:30' })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });
});

describe('pending requests', () => {
  it('are counted per facility and date without saying who sent them', async () => {
    await pendingEvents(2);
    const day = (await call('fac1', 'get', `/admin/usage-status?date=${WED}`)).body;
    expect(day.H1).toEqual({ name: 'H1', usage: [], pending: [{ startTime: '10:00', endTime: '12:00' }, { startTime: '11:00', endTime: '13:00' }] });
    expect(await pendingOf('H1', '2026-12-24')).toEqual([]);
  });

  it('lose to any direct booking they overlap, and only then', async () => {
    await pendingEvents(3); // 10–12, 11–13, 12–14
    await event('fac1', { startTime: '10:30', endTime: '12:00' }).expect(201);
    expect(await statuses()).toEqual(['rejected', 'accepted', 'rejected', 'pending']);

    await event('csea1', { facilityName: 'R1', startTime: '11:00', endTime: '12:00' }).expect(201);
    await event('csea1', { facilityName: 'R1', startTime: '11:00', endTime: '12:00', date: '2026-12-30' }).expect(201);
    await book('repP1', { courseCode: 'CS101', facultyId: 'fac1' }).expect(201);
    const inRoom = async () => (await FacilityRequest.find({ facilityName: 'R1' }).sort({ date: 1 })).map((r) => r.status);
    expect(await inRoom()).toEqual(['rejected', 'pending']);
    await addClass({ facultyId: 'fac2' }).expect(201); // every Wednesday
    expect(await inRoom()).toEqual(['rejected', 'rejected']);
  });
});

describe('admin decisions', () => {
  it('never accepts two overlapping requests, even at the same moment', async () => {
    const [a, b] = await pendingEvents(2);
    const results = await Promise.all([setStatus(a._id, 'accepted'), setStatus(b._id, 'accepted')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await FacilityRequest.countDocuments({ status: 'accepted' })).toBe(1);
  });

  it('rejects overlapping pending requests when one is accepted, and keeps others', async () => {
    const [a, , c] = await pendingEvents(3);
    await setStatus(a._id, 'accepted').expect(200);
    expect(await statuses()).toEqual(['accepted', 'rejected', 'pending']);
    await setStatus(c._id, 'accepted').expect(200);
  });

  it('only decides pending requests, and refuses new ones that overlap an accepted one', async () => {
    const [a] = await pendingEvents(1);
    await setStatus(a._id, 'accepted').expect(200);
    expect((await setStatus(a._id, 'rejected')).body.error).toMatch(/already been accepted/);
    expect((await setStatus('0123456789abcdef01234567', 'accepted')).status).toBe(404);
    expect((await event('csea1', { startTime: '11:00', endTime: '11:30' })).status).toBe(409);
  });
});

describe('student reps request a hall for their class', () => {
  const CLASS = { periodNo: 4, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'H1' };
  const ask = (userId, fields) => call(userId, 'post', '/class-requests', { ...CLASS, date: WED, ...fields });
  const weekly = (fields) => ask('repP1', { date: undefined, semesterId: String(campus.semester._id), day: 3, ...fields });

  it('one date: accepting it books the hall for the class', async () => {
    const { id } = (await ask('repP1').expect(201)).body;
    expect(await Reservation.countDocuments()).toBe(0);
    const [listed] = (await call('admin1', 'get', '/requests?status=pending')).body;
    expect(listed).toMatchObject({ purpose: 'class', hasPdf: false, courseName: 'DBMS', facultyName: 'Dr. John Doe', classLabel: 'BE CSE · Year 2 · Batch P', startTime: '11:25', endTime: '12:15' });
    await setStatus(id, 'accepted').expect(200);
    expect(await Reservation.findOne().lean()).toMatchObject({ facilityName: 'H1', date: WED, periodNo: 4, bookedBy: 'repP1', classKey: campus.classP, courseCode: 'CS101', facultyId: 'fac1' });
    expect((await event('fac2', { startTime: '12:00', endTime: '13:00' })).status).toBe(409);
    expect((await withdraw(id, 'repP1')).body.error).toMatch(/class timetable/);
  });

  it('every week: accepting it adds the class to the timetable; pending ones count on each of its dates', async () => {
    const { id } = (await weekly().expect(201)).body;
    expect(await pendingOf('H1')).toEqual([{ startTime: '11:25', endTime: '12:15' }]);
    expect(await pendingOf('H1', '2027-01-06')).toHaveLength(1);
    expect(await pendingOf('H1', '2026-12-24')).toEqual([]);
    const options = (await call('repQ1', 'get', `/timetable/options?semesterId=${campus.semester._id}&day=3&periodNo=4`)).body;
    expect(options.places.find((p) => p.name === 'H1').pending).toBe(1);
    await setStatus(id, 'accepted').expect(200);
    expect(await TimetableEntry.findOne().lean()).toMatchObject({ classKey: campus.classP, day: 3, periodNo: 4, facilityName: 'H1', facilityType: 'hall' });
  });

  it('stays pending when it cannot be accepted, with the reason', async () => {
    const { id } = (await weekly().expect(201)).body;
    await addClass({ facilityName: 'R2' }).expect(201); // the faculty member now teaches elsewhere
    const refused = await setStatus(id, 'accepted');
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatch(/^Dr\. John Doe is already taken/);
    expect((await FacilityRequest.findById(id)).status).toBe('pending');
    await withdraw(id, 'repP1').expect(200);
  });

  it('a weekly request loses to a class that gets the hall, and only one of two is accepted', async () => {
    const { id } = (await weekly().expect(201)).body;
    const { id: other } = (await ask('repQ1', { date: undefined, semesterId: String(campus.semester._id), day: 3, facultyId: 'fac2' }).expect(201)).body;
    await setStatus(id, 'accepted').expect(200);
    expect((await FacilityRequest.findById(other)).status).toBe('rejected');
  });

  it('checks the hall, the class details, the window, and refuses the same request twice', async () => {
    expect((await ask('repP1', { facilityName: 'R1' })).body.error).toMatch(/needs no approval/);
    expect((await ask('repP1', { courseCode: 'XX9' })).status).toBe(400);
    expect((await ask('repP1', { date: '2026-12-28' })).body.error).toMatch(/next 6 days/);
    expect((await ask('repP1', { semesterId: String(campus.semester._id), day: 3 })).status).toBe(400); // date and weekly
    expect((await ask('fac1')).status).toBe(403);
    await ask('repP1').expect(201);
    expect((await ask('repP2')).status).toBe(409);
  });
});

describe('withdrawing (Q6)', () => {
  it('works while pending or accepted, once, and only for the requester', async () => {
    const [a] = await pendingEvents(1);
    expect((await withdraw(a._id, 'fac1')).status).toBe(404);
    await setStatus(a._id, 'accepted').expect(200);
    await withdraw(a._id, 'csea1').expect(200);
    expect((await withdraw(a._id, 'csea1')).status).toBe(409);
    await event('fac1').expect(201);
  });

  it('refuses once the event has started', async () => {
    const [a] = await pendingEvents(1);
    await setStatus(a._id, 'accepted').expect(200);
    freezeTime('2026-12-23T10:30:00+05:30');
    const { token } = (await request(app).post('/api/login').send({ userId: 'csea1', password: 'Passw0rd!' })).body;
    const res = await request(app).post(`/api/requests/${a._id}/withdraw`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already started/);
  });
});
