/**
 * Hall and auditorium request workflow (docs/DECISIONS.md Q1, Q4, Q6): windows, overlap checks,
 * atomic acceptance, state transitions and withdrawal by the requester.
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
const HallRequest = cjsRequire('../../src/models/HallRequest');
const AuditoriumRequest = cjsRequire('../../src/models/AuditoriumRequest');

const NOW = '2026-12-21T08:00:00+05:30'; // Monday
const PDF = Buffer.from('%PDF-1.4\n%EOF\n');

let stopDatabase;
let app;
const tokens = {};
const passwords = {};

beforeAll(async () => {
  stopDatabase = await startTestDatabase();
});
afterAll(async () => {
  unfreezeTime();
  await stopDatabase?.();
});

async function login(userId) {
  tokens[userId] = (await request(app).post('/api/login').send({ userId, password: passwords[userId] })).body.token;
}
const as = (userId) => ({ Authorization: `Bearer ${tokens[userId]}` });

beforeEach(async () => {
  freezeTime(NOW);
  await clearDatabase();
  app = buildTestApp();
  for (const [userId, role] of [['admin1', 'admin'], ['fac1', 'faculty'], ['fac2', 'faculty'], ['sec1', 'secretary'], ['rep1', 'student_rep']]) {
    passwords[userId] = (await createUser({ userId, role })).password;
    await login(userId);
  }
  await Facility.create([
    { name: 'H1', type: 'hall' },
    { name: 'Main', type: 'auditorium', location: 'Block A', capacity: 500, features: ['AC'] },
    { name: 'Annex', type: 'auditorium' },
    { name: 'Old Hall', type: 'auditorium', bookable: false },
  ]);
});

function requestHall(userId, fields) {
  return request(app)
    .post('/api/hall-request')
    .set(as(userId))
    .field({ hallName: 'H1', date: '2027-01-05', startTime: '10:00', endTime: '11:00', eventName: 'Talk', ...fields })
    .attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
}

function requestAudi(userId, fields) {
  return request(app)
    .post('/api/audi-request')
    .set(as(userId))
    .field({ venue: 'Main', date: '2027-01-05', startTime: '10:00', endTime: '12:00', eventName: 'Fest', ...fields })
    .attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
}

const setStatus = (kind, id, status) =>
  request(app).post(`/api/${kind}-requests/${id}/status`).set(as('admin1')).send({ status });

async function pendingHalls(n) {
  for (let i = 0; i < n; i += 1) {
    await requestHall(i % 2 ? 'fac2' : 'fac1', { startTime: `1${i}:00`, endTime: `1${i + 2}:00` }).expect(200);
  }
  return HallRequest.find().sort({ startTime: 1 }).lean();
}

describe('request windows (Q4)', () => {
  it('limits requests to 60 days ahead, or 7 days for Student Reps, and to the future', async () => {
    expect((await requestHall('fac1', { date: '2027-02-19' })).status).toBe(200);
    expect((await requestHall('fac1', { date: '2027-02-22' })).status).toBe(400);
    expect((await requestHall('rep1', { date: '2026-12-28' })).body.error).toMatch(/today and the next 6 days/);
    expect((await requestAudi('sec1', { date: '2027-02-22' })).status).toBe(400);
    expect((await requestHall('fac1', { date: '2026-12-21', startTime: '07:00', endTime: '08:30' })).body.error).toMatch(/already started/);
    expect((await requestHall('fac1', { date: '2026-12-21', startTime: '09:00', endTime: '10:00' })).status).toBe(200);
  });
});

describe('accepting requests', () => {
  it('never accepts two overlapping requests, even when accepted at the same moment', async () => {
    const [a, b] = await pendingHalls(2); // 10:00–12:00 and 11:00–13:00 overlap
    const results = await Promise.all([setStatus('hall', a._id, 'accepted'), setStatus('hall', b._id, 'accepted')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await HallRequest.countDocuments({ status: 'accepted' })).toBe(1);
  });

  it('rejects overlapping pending requests when one is accepted, and keeps others', async () => {
    const [a, , c] = await pendingHalls(3); // 10–12, 11–13, 12–14
    await setStatus('hall', a._id, 'accepted').expect(200);
    const statuses = (await HallRequest.find().sort({ startTime: 1 }).lean()).map((r) => r.status);
    expect(statuses).toEqual(['accepted', 'rejected', 'pending']);
    expect((await setStatus('hall', c._id, 'accepted')).status).toBe(200);
  });

  it('only decides pending requests', async () => {
    const [a] = await pendingHalls(1);
    await setStatus('hall', a._id, 'rejected').expect(200);
    const again = await setStatus('hall', a._id, 'accepted');
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/already been rejected/);
    expect((await setStatus('hall', '0123456789abcdef01234567', 'accepted')).status).toBe(404);
  });

  it('refuses a new request that overlaps an accepted one', async () => {
    const [a] = await pendingHalls(1);
    await setStatus('hall', a._id, 'accepted').expect(200);
    expect((await requestHall('fac2', { startTime: '11:00', endTime: '11:30' })).status).toBe(409);
  });

  it('checks auditorium overlaps per venue', async () => {
    await requestAudi('fac1').expect(200);
    await requestAudi('sec1', { startTime: '11:00', endTime: '13:00' }).expect(200);
    await requestAudi('sec1', { venue: 'Annex', startTime: '11:00', endTime: '13:00' }).expect(200);
    const [main1, main2, annex] = await AuditoriumRequest.find().sort({ bookedAt: 1 }).lean();
    await setStatus('audi', main1._id, 'accepted').expect(200);
    expect((await setStatus('audi', main2._id, 'accepted')).status).toBe(409);
    expect((await setStatus('audi', annex._id, 'accepted')).status).toBe(200);
  });
});

describe('withdrawing (Q6)', () => {
  it('lets the requester withdraw a pending request', async () => {
    const [a] = await pendingHalls(1);
    await request(app).post(`/api/hall-requests/${a._id}/withdraw`).set(as('fac1')).expect(200);
    expect((await HallRequest.findById(a._id)).status).toBe('withdrawn');
  });

  it('lets the requester withdraw an accepted request before the event, which frees the hall', async () => {
    const [a] = await pendingHalls(1);
    await setStatus('hall', a._id, 'accepted').expect(200);
    await request(app).post(`/api/hall-requests/${a._id}/withdraw`).set(as('fac1')).expect(200);
    expect((await requestHall('fac2')).status).toBe(200);
  });

  it('refuses once the event has started', async () => {
    const [a] = await pendingHalls(1);
    await setStatus('hall', a._id, 'accepted').expect(200);
    freezeTime('2027-01-05T10:30:00+05:30');
    await login('fac1');
    const res = await request(app).post(`/api/hall-requests/${a._id}/withdraw`).set(as('fac1'));
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already started/);
  });

  it('does not let anyone else withdraw it, and not twice', async () => {
    const [a] = await pendingHalls(1);
    expect((await request(app).post(`/api/hall-requests/${a._id}/withdraw`).set(as('fac2'))).status).toBe(404);
    await request(app).post(`/api/hall-requests/${a._id}/withdraw`).set(as('fac1')).expect(200);
    expect((await request(app).post(`/api/hall-requests/${a._id}/withdraw`).set(as('fac1'))).status).toBe(409);
  });

  it('works for auditorium requests too', async () => {
    await requestAudi('sec1').expect(200);
    const audi = await AuditoriumRequest.findOne().lean();
    await request(app).post(`/api/audi-requests/${audi._id}/withdraw`).set(as('sec1')).expect(200);
    const mine = await request(app).get('/api/audi-requests?status=withdrawn').set(as('sec1'));
    expect(mine.body).toHaveLength(1);
  });
});

describe('managed auditoriums (Q13)', () => {
  it('lists bookable auditoriums with their details for requesters', async () => {
    const res = await request(app).get('/api/facilities/auditoriums').set(as('fac1')).expect(200);
    expect(res.body).toEqual([
      { name: 'Annex', location: '', capacity: null, features: [] },
      { name: 'Main', location: 'Block A', capacity: 500, features: ['AC'] },
    ]);
  });

  it('accepts requests only for a bookable auditorium', async () => {
    for (const venue of ['Nowhere', 'Old Hall', 'H1']) {
      const res = await requestAudi('fac1', { venue }).expect(400);
      expect(res.body.error).toMatch(/not an auditorium that can be requested/);
    }
    await requestAudi('fac1', { venue: 'Main' }).expect(200);
  });

  it('shows accepted auditorium bookings in the usage view', async () => {
    await requestAudi('sec1').expect(200);
    const audi = await AuditoriumRequest.findOne();
    await setStatus('audi', audi._id, 'accepted').expect(200);
    const usage = await request(app).get('/api/admin/usage-status?date=2027-01-05').set(as('admin1')).expect(200);
    expect(usage.body.Main).toMatchObject({ type: 'auditorium', usage: [{ startTime: '10:00', endTime: '12:00', bookedBy: 'sec1', eventName: 'Fest' }] });
  });

  it('lets the admin create and edit an auditorium with its details', async () => {
    const created = await request(app).post('/api/facilities').set(as('admin1'))
      .send({ name: 'Open Air', type: 'auditorium', location: 'Lawn', capacity: 1000, features: ['Stage'] }).expect(201);
    expect(created.body).toMatchObject({ type: 'auditorium', location: 'Lawn', capacity: 1000, features: ['Stage'], bookable: true });
    const updated = await request(app).put(`/api/facilities/${created.body._id}`).set(as('admin1'))
      .send({ capacity: 800, features: ['Stage', 'Lights'] }).expect(200);
    expect(updated.body).toMatchObject({ capacity: 800, features: ['Stage', 'Lights'], location: 'Lawn', bookable: true });
    const empty = await request(app).put(`/api/facilities/${created.body._id}`).set(as('admin1')).send({}).expect(400);
    expect(empty.body.code).toBe('VALIDATION_ERROR');
  });
});
