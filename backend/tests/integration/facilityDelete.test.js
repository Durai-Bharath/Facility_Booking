/**
 * K6 (docs/DECISIONS.md): a facility that is still in use from today on can't be deleted. Past use
 * doesn't block, and history keeps the name.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import {
  startTestDatabase, clearDatabase, buildTestApp, createUser, cjsRequire, freezeTime, unfreezeTime,
} from '../helpers/testApp.js';

const Facility = cjsRequire('../../src/models/Facility');
const Reservation = cjsRequire('../../src/models/Reservation');
const FacilityRequest = cjsRequire('../../src/models/FacilityRequest');
const Semester = cjsRequire('../../src/models/Semester');
const TimetableEntry = cjsRequire('../../src/models/TimetableEntry');

// Monday 21 Dec 2026, 08:00 IST.
const TODAY = '2026-12-21';
let stopDatabase;
let app;
let token;

beforeAll(async () => {
  stopDatabase = await startTestDatabase();
  freezeTime(`${TODAY}T08:00:00+05:30`);
});
afterAll(async () => {
  unfreezeTime();
  await stopDatabase?.();
});

beforeEach(async () => {
  await clearDatabase();
  app = buildTestApp();
  const { password } = await createUser({ userId: 'admin1', role: 'admin' });
  token = (await request(app).post('/api/login').send({ userId: 'admin1', password })).body.token;
});

const remove = (facility) => request(app).delete(`/api/facilities/${facility._id}`).set('Authorization', `Bearer ${token}`);
const reservation = (over) => Reservation.create({ facilityName: 'KP101', type: 'room', date: TODAY, periodNo: 3, bookedBy: 'fac1', ...over });
const hallRequest = (over) => FacilityRequest.create({ purpose: 'event', facilityType: 'hall', userId: 'fac1', facilityName: 'Seminar Hall A', startTime: '10:00', endTime: '11:00', eventName: 'Talk', date: TODAY, status: 'pending', ...over });

describe('deleting a facility that is still in use (K6)', () => {
  it('refuses a room with a booking today or later, and says what blocks it', async () => {
    const room = await Facility.create({ name: 'KP101', type: 'room' });
    await reservation({});
    await reservation({ date: '2027-01-04', periodNo: 1 });

    const res = await remove(room);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('FACILITY_IN_USE');
    expect(res.body.error).toMatch(/KP101 can't be deleted: it still has 2 future bookings/);
    expect(res.body.details).toEqual({ bookings: 2, classes: 0, requests: 0 });
    expect(await Facility.exists({ _id: room._id })).toBeTruthy();
  });

  it('refuses a room a class timetable still uses, but not one of a finished semester', async () => {
    const lab = await Facility.create({ name: 'CS Lab 1', type: 'lab' });
    const semester = await Semester.create({ name: 'S', startDate: '2026-07-01', endDate: '2026-12-31' });
    await TimetableEntry.create({ semesterId: semester._id, classKey: 'x|2|P', day: 1, periodNo: 1, courseCode: 'CS102', facultyId: 'fac1', facilityName: 'CS Lab 1', facilityType: 'lab' });
    const res = await remove(lab);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/1 weekly class\b/);

    await semester.set({ endDate: '2026-12-18' }).save();
    expect((await remove(lab)).status).toBe(200);
  });

  it('refuses a hall with a pending or accepted request; rejected and withdrawn ones do not count', async () => {
    const hall = await Facility.create({ name: 'Seminar Hall A', type: 'hall' });
    await hallRequest({ status: 'accepted', date: '2026-12-30' });
    await hallRequest({ status: 'rejected' });
    await hallRequest({ status: 'withdrawn' });
    const res = await remove(hall);
    expect(res.status).toBe(409);
    expect(res.body.details).toEqual({ bookings: 0, classes: 0, requests: 1 });
    expect(res.body.error).toMatch(/1 event or pending request\b/);

    await FacilityRequest.updateMany({ status: 'accepted' }, { status: 'withdrawn' });
    expect((await remove(hall)).status).toBe(200);
  });

  it('allows deleting when only past use exists, and keeps those records', async () => {
    const room = await Facility.create({ name: 'KP101', type: 'room' });
    await reservation({ date: '2026-12-18' });
    await hallRequest({ facilityName: 'KP101', date: '2026-12-18', status: 'accepted' });

    const res = await remove(room);
    expect(res.status).toBe(200);
    expect(await Facility.exists({ _id: room._id })).toBeNull();
    expect(await Reservation.countDocuments({ facilityName: 'KP101' })).toBe(1);
  });

  it('only counts use of the facility being deleted', async () => {
    const room = await Facility.create({ name: 'KP101', type: 'room' });
    await reservation({ facilityName: 'KP102' });
    expect((await remove(room)).status).toBe(200);
  });

  it('still answers 404 for an unknown facility', async () => {
    const res = await request(app).delete('/api/facilities/64b000000000000000000000').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});
