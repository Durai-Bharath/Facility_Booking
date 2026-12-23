/** Programs, courses, semesters, and the user and facility fields that depend on them. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createCampus, cjsRequire, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const Reservation = cjsRequire('../../src/models/Reservation');
const FacilityRequest = cjsRequire('../../src/models/FacilityRequest');
const TimetableEntry = cjsRequire('../../src/models/TimetableEntry');
const Facility = cjsRequire('../../src/models/Facility');
const User = cjsRequire('../../src/models/User');

let stopDatabase;
let app;
let campus;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });
beforeEach(async () => {
  freezeTime('2026-12-21T08:00:00+05:30');
  await clearDatabase();
  app = buildTestApp();
  campus = await createCampus(app, request);
});

const admin = (method, path, body) => {
  const req = request(app)[method](`/api${path}`).set(campus.as('admin1'));
  return body ? req.send(body) : req;
};
const useR1 = () => admin('post', '/timetable/entries', {
  semesterId: campus.semester._id, classKey: campus.classP, day: 3, periodNo: 4, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R1',
}).expect(201);

describe('programs', () => {
  it('can be added, renamed and given batches, but nothing in use can be taken away', async () => {
    const { _id } = (await admin('post', '/programs', { name: 'BE IT', years: 4, batches: ['P'] }).expect(201)).body;
    await admin('put', `/programs/${_id}`, { name: 'B.Tech IT', batches: ['P', 'Q'] }).expect(200);
    await admin('delete', `/programs/${_id}`).expect(200);
    expect((await admin('post', '/programs', { name: 'X', years: 2, batches: ['P', 'P'] })).status).toBe(400);

    const id = campus.program._id;
    const lost = await admin('put', `/programs/${id}`, { batches: ['Q', 'N'] }).expect(409);
    expect(lost.body.error).toMatch(/Year 2 · Batch P/);
    expect((await admin('put', `/programs/${id}`, { years: 1 })).status).toBe(409);
    expect((await admin('delete', `/programs/${id}`)).status).toBe(409);
    await admin('put', `/programs/${id}`, { batches: ['P', 'Q', 'N', 'R'], years: 4 }).expect(200);
  });
});

describe('courses and semesters', () => {
  it('courses are unique by code, and one used in a timetable cannot be deleted', async () => {
    expect((await admin('post', '/courses', { code: 'cs101', name: 'Again' })).status).toBe(409);
    await useR1();
    const list = (await admin('get', '/courses')).body;
    expect((await admin('delete', `/courses/${list[0]._id}`)).body.code).toBe('COURSE_IN_USE');
    await admin('put', `/courses/${list[1]._id}`, { name: 'Computer Networks' }).expect(200);
    await admin('delete', `/courses/${list[1]._id}`).expect(200);
  });

  it('many courses at once: good rows are added, each other row says why not', async () => {
    const res = await admin('post', '/courses/bulk', { courses: [
      { code: 'ma201', name: 'Probability, and Statistics' }, { code: 'MA201', name: 'Again' }, { code: 'cs101', name: 'DBMS' }, { code: 'CS#1', name: 'X' }, { code: 'CS300' },
    ] }).expect(200);
    expect(res.body.created).toEqual(['MA201']);
    expect(res.body.failed).toEqual([
      { code: 'MA201', reason: 'Duplicate in this upload' },
      { code: 'CS101', reason: 'Already in the course list' },
      { code: 'CS#1', reason: 'code may only contain letters, digits, spaces and . _ -' },
      { code: 'CS300', reason: 'name is required' },
    ]);
    expect((await admin('post', '/courses/bulk', { courses: [] })).status).toBe(400);
  });

  it('semesters cannot overlap or run backwards, and one with timetables cannot be deleted', async () => {
    expect((await admin('post', '/semesters', { name: 'B', startDate: '2027-04-30', endDate: '2027-08-01' })).body.error).toMatch(/overlap Even 2026-27/);
    expect((await admin('post', '/semesters', { name: 'B', startDate: '2027-08-01', endDate: '2027-07-01' })).status).toBe(400);
    const { _id } = (await admin('post', '/semesters', { name: 'Odd 2027-28', startDate: '2027-07-01', endDate: '2027-11-30' }).expect(201)).body;
    await admin('delete', `/semesters/${_id}`).expect(200);
    await useR1();
    expect((await admin('delete', `/semesters/${campus.semester._id}`)).status).toBe(409);
  });
});

describe('registering users', () => {
  const rep = { userId: 'rep9', password: 'p', role: 'student_rep', email: 'r@example.test', name: 'Rep Nine', program: 'BE CSE', year: 2, batch: 'P' };

  it('student reps need a class that exists; several can represent the same one', async () => {
    await admin('post', '/register', rep).expect(201);
    const saved = await User.findOne({ userId: 'rep9' });
    expect(saved.classKey).toBe(campus.classP);
    expect(await User.countDocuments({ classKey: campus.classP })).toBe(3);
    await admin('post', '/register', { ...rep, userId: 'me1', program: 'ME CSE', year: 1, batch: '' }).expect(201);
    for (const bad of [{ program: undefined }, { program: 'BE Civil' }, { batch: 'Z' }, { batch: undefined }, { year: 5 }, { program: 'ME CSE', batch: 'P' }]) {
      expect((await admin('post', '/register', { ...rep, userId: 'bad', ...bad })).status).toBe(400);
    }
  });

  it('everyone needs a name; the removed roles are refused', async () => {
    for (const role of ['admin', 'csea', 'faculty', 'student_rep']) {
      expect((await admin('post', '/register', { ...rep, role, name: undefined })).body.error).toBe('name is required');
    }
    for (const role of ['student', 'secretary']) {
      expect((await admin('post', '/register', { userId: 'x', password: 'p', role, name: 'X', email: 'x@example.test' })).status).toBe(400);
    }
  });

  it('bulk registration reads the class from the row and explains each failure', async () => {
    const res = await admin('post', '/register/bulk', { users: [
      { ...rep, year: '2' },
      { ...rep, userId: 'rep10', batch: 'Z' },
      { ...rep, userId: 'rep9' },
      { ...rep, userId: 'fac1', role: 'faculty', name: 'Dr X' },
      { userId: 'cs9', password: 'p', role: 'csea', email: 'c@example.test', name: 'C Nine', program: '', year: '', batch: '' },
    ] }).expect(200);
    expect(res.body.created).toEqual(['rep9', 'cs9']);
    expect(res.body.failed.map((f) => f.reason)).toEqual(['Choose a batch of BE CSE: P, Q, N', 'Duplicate in this upload', 'A user with ID fac1 already exists.']);
  });

  it('the admin can move a rep to another class and change names', async () => {
    const moved = await admin('put', '/users/repP1', { program: 'BE CSE', year: 3, batch: 'Q' }).expect(200);
    expect(moved.body.classLabel).toBe('BE CSE · Year 3 · Batch Q');
    expect(moved.body).not.toHaveProperty('password');
    expect((await admin('put', '/users/fac1', { program: 'BE CSE', year: 3, batch: 'Q' })).status).toBe(400);
    expect((await admin('put', '/users/fac1', { name: '' })).status).toBe(400);
    expect((await admin('put', '/users/fac1', { name: 'Dr. J. Doe' })).body.name).toBe('Dr. J. Doe');
    await admin('put', '/users/admin1', { name: 'Asha' }).expect(200);
    expect((await request(app).post('/api/login').send({ userId: 'admin1', password: 'Passw0rd!' })).body.name).toBe('Asha');
  });
});

describe('deleting users', () => {
  it('keeps a faculty member who is still in a timetable; releases everything else a user holds', async () => {
    await useR1();
    expect((await admin('delete', '/users/fac1')).body.code).toBe('FACULTY_IN_TIMETABLE');
    expect((await admin('post', '/users/bulk-delete', { userIds: ['fac1', 'ghost'] })).body.failed).toHaveLength(2);
    await Reservation.create({ facilityName: 'R2', type: 'room', date: '2026-12-23', periodNo: 1, bookedBy: 'fac2' });
    await FacilityRequest.create({ purpose: 'event', facilityType: 'hall', userId: 'fac2', facilityName: 'H1', date: '2026-12-23', startTime: '10:00', endTime: '11:00', eventName: 'T', status: 'accepted' });
    await admin('delete', '/users/fac2').expect(200);
    expect(await Reservation.countDocuments()).toBe(0);
    expect((await FacilityRequest.findOne()).status).toBe('withdrawn');
  });
});

describe('facilities', () => {
  const idOf = async (name) => (await Facility.findOne({ name }))._id;

  it('rooms, labs and halls need a capacity; projectors have none; auditoriums are gone', async () => {
    expect((await admin('post', '/facilities', { name: 'R9', type: 'room' })).body.error).toMatch(/capacity/);
    expect((await admin('post', '/facilities', { name: 'P9', type: 'projector', capacity: 5 })).status).toBe(400);
    await admin('post', '/facilities', { name: 'P9', type: 'projector' }).expect(201);
    expect((await admin('post', '/facilities', { name: 'A', type: 'auditorium', capacity: 5 })).status).toBe(400);
    expect((await admin('put', `/facilities/${await idOf('R1')}`, { capacity: null })).status).toBe(400);
  });

  it('every type can be edited, and a new name follows into bookings, timetables and requests', async () => {
    await useR1();
    await Reservation.create({ facilityName: 'R1', type: 'room', date: '2026-12-24', periodNo: 1, bookedBy: 'fac2' });
    await FacilityRequest.create({ purpose: 'event', facilityType: 'hall', userId: 'fac2', facilityName: 'H1', date: '2026-12-23', startTime: '10:00', endTime: '11:00', eventName: 'T' });
    await admin('put', `/facilities/${await idOf('R1')}`, { name: 'KP101', capacity: 75, location: 'KP' }).expect(200);
    await admin('put', `/facilities/${await idOf('H1')}`, { name: 'Main Hall' }).expect(200);
    await admin('put', `/facilities/${await idOf('P1')}`, { name: 'Epson 1', location: 'Store' }).expect(200);
    expect((await Reservation.findOne()).facilityName).toBe('KP101');
    expect((await TimetableEntry.findOne()).facilityName).toBe('KP101');
    expect((await FacilityRequest.findOne()).facilityName).toBe('Main Hall');
    expect((await admin('put', `/facilities/${await idOf('R2')}`, { name: 'KP101' })).status).toBe(409);
  });
});
