/**
 * Phase 2 security behaviour: identity comes from the token, non-admins see only their own data, accounts are re-checked on every request, and input is validated.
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
  freezeTime,
  unfreezeTime,
} from '../helpers/testApp.js';

const Facility = cjsRequire('../../src/models/Facility');
const HallRequest = cjsRequire('../../src/models/HallRequest');
const User = cjsRequire('../../src/models/User');

const PDF = Buffer.from('%PDF-1.4\n%EOF\n');
// Monday 21 Dec 2026, 08:00 IST.
const NOW = '2026-12-21T08:00:00+05:30';
const SLOT = { date: '2026-12-23', periodNo: 2, type: 'room' };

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
    { name: 'KP101', type: 'room' },
  ]);
});

const as = (role) => ({ Authorization: `Bearer ${tokens[role]}` });

const book = (role, fields) => request(app).post('/api/bookings').set(as(role)).send({ ...SLOT, facilityName: 'R101', ...fields });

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
    await book('faculty').expect(201);
    await book('student_rep', { facilityName: 'R102' }).expect(201);
    const mine = await request(app).get('/api/booking-history').set(as('faculty'));
    expect(mine.body.map((h) => h.facility.name)).toEqual(['R101']);
    expect((await request(app).get('/api/booking-history').set(as('admin'))).body).toHaveLength(2);
  });
});

describe('accounts are re-checked on every request', () => {
  it('a deleted user’s token stops working immediately', async () => {
    await User.deleteOne({ userId: 'faculty1' });
    const res = await request(app).get('/api/allFacilities').set(as('faculty'));
    expect(res.status).toBe(401);
  });

  it('a role change takes effect without logging in again', async () => {
    await request(app).get('/api/my-day?date=2027-01-05').set(as('faculty')).expect(200);
    await User.updateOne({ userId: 'faculty1' }, { role: 'csea' });
    await request(app).get('/api/my-day?date=2027-01-05').set(as('faculty')).expect(403);
  });
});

describe('input validation', () => {
  it('rejects query operators smuggled into the login body', async () => {
    const res = await request(app).post('/api/login').send({ userId: { $ne: null }, password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 with a readable message instead of a 500 for a missing body', async () => {
    const res = await request(app).post('/api/bookings').set(as('faculty'));
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('date is required');
  });

  it.each([
    ['date', { date: '2026-02-30' }, /not a valid calendar date/],
    ['periodNo', { periodNo: 9 }, /periodNo must be at most 8/],
    ['type', { type: 'spaceship' }, /no facility type "spaceship"/],
    ['facilityName', { facilityName: '   ' }, /facilityName is required/],
  ])('validates %s on a booking', async (_field, fields, message) => {
    const res = await book('faculty', fields);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(message);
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

  it('bulk registration reports invalid and duplicate rows individually', async () => {
    const res = await request(app)
      .post('/api/register/bulk')
      .set(as('admin'))
      .send({
        users: [
          { userId: 'new1', password: 'p', role: 'csea', name: 'N', email: 'n1@example.test' },
          { userId: 'new1', password: 'p', role: 'csea', name: 'N', email: 'n1b@example.test' },
          { userId: 'new2', password: 'p', role: 'csea', name: 'N', email: 'not-an-email' },
          { userId: 'new3', password: 'p', role: 'wizard', name: 'N', email: 'n3@example.test' },
          { userId: 'faculty1', password: 'p', role: 'faculty', name: 'Dr F', email: 'f@example.test' },
        ],
      });
    expect(res.status).toBe(200);
    expect(res.body.created).toEqual(['new1']);
    expect(res.body.failed.map((f) => f.userId)).toEqual(['new1', 'new2', 'new3', 'faculty1']);
    expect(res.body.failed[1].reason).toMatch(/email/);
  });

  it('returns 409 when registering an existing user id', async () => {
    const res = await request(app)
      .post('/api/register')
      .set(as('admin'))
      .send({ userId: 'faculty1', password: 'p', role: 'faculty', name: 'Dr F', email: 'x@example.test' });
    expect(res.status).toBe(409);
  });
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
    await book('faculty', { facilityName: { $gt: '' } }).expect(400);
    await request(app).post('/api/users/bulk-delete').set(as('admin')).send({ userIds: [{ $ne: 'admin' }] }).expect(400);
    expect(await User.countDocuments()).toBeGreaterThan(1);
  });
});
