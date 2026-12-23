/**
 * Hall bookings (docs/DECISIONS.md Q1, Q4, Q6): faculty book directly; CSEA and student reps send a request.
 * Windows, overlap checks, atomic acceptance, state transitions and withdrawal.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createCampus, cjsRequire, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const HallRequest = cjsRequire('../../src/models/HallRequest');
const HolidayDay = cjsRequire('../../src/models/HolidayDay');

const NOW = '2026-12-21T08:00:00+05:30'; // Monday
const PDF = Buffer.from('%PDF-1.4\n%EOF\n');

let stopDatabase;
let app;
let as;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });
beforeEach(async () => {
  freezeTime(NOW);
  await clearDatabase();
  app = buildTestApp();
  ({ as } = await createCampus(app, request));
});

const FIELDS = { hallName: 'H1', date: '2026-12-23', startTime: '10:00', endTime: '11:00', eventName: 'Talk' };
const sendHall = (userId, fields) => request(app).post('/api/hall-request').set(as(userId)).field({ ...FIELDS, ...fields });
const requestHall = (userId, fields) => sendHall(userId, fields).attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
const setStatus = (id, status) => request(app).post(`/api/hall-requests/${id}/status`).set(as('admin1')).send({ status });
const statuses = async () => (await HallRequest.find().sort({ startTime: 1, bookedAt: 1 }).lean()).map((r) => r.status);

async function pendingHalls(n) {
  for (let i = 0; i < n; i += 1) {
    await requestHall(i % 2 ? 'repP1' : 'csea1', { startTime: `1${i}:00`, endTime: `1${i + 2}:00` }).expect(200);
  }
  return HallRequest.find().sort({ startTime: 1 }).lean();
}

describe('faculty book halls directly', () => {
  it('is accepted at once, without a PDF, while CSEA and student reps wait for the admin', async () => {
    expect((await sendHall('fac1').expect(200)).body.status).toBe('accepted');
    expect((await requestHall('csea1', { startTime: '12:00', endTime: '13:00' }).expect(200)).body.status).toBe('pending');
    expect((await requestHall('repP1', { startTime: '14:00', endTime: '15:00' }).expect(200)).body.status).toBe('pending');
    for (const userId of ['csea1', 'repP1']) {
      const noPdf = await sendHall(userId, { startTime: '15:00', endTime: '16:00' });
      expect(noPdf.status).toBe(400);
      expect(noPdf.body.error).toMatch(/PDF is required/);
    }
  });

  it('works the same for the admin, with no limit on how far ahead', async () => {
    expect((await sendHall('admin1', { date: '2027-06-01' }).expect(200)).body.status).toBe('accepted');
    await requestHall('csea1').expect(200);
    await sendHall('admin1').expect(200);
    expect((await sendHall('fac1')).status).toBe(409);
    const list = (await request(app).get('/api/hall-requests').set(as('admin1')).expect(200)).body;
    expect(list.map((r) => [r.userId, r.status]).sort()).toEqual([['admin1', 'accepted'], ['admin1', 'accepted'], ['csea1', 'rejected']]);
  });

  it('rejects the pending requests it overlaps, and no others', async () => {
    await pendingHalls(3); // 10–12, 11–13, 12–14
    await sendHall('fac1', { startTime: '10:30', endTime: '12:00' }).expect(200);
    expect(await statuses()).toEqual(['rejected', 'accepted', 'rejected', 'pending']);
  });

  it('never double books, even at the same moment', async () => {
    const results = await Promise.all(['fac1', 'fac2', 'fac1'].map((id) => sendHall(id)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await HallRequest.countDocuments({ status: 'accepted' })).toBe(1);
  });

  it('can be withdrawn by the faculty member, and by the admin', async () => {
    await sendHall('fac1').expect(200);
    const booking = await HallRequest.findOne().lean();
    await request(app).post(`/api/hall-requests/${booking._id}/withdraw`).set(as('fac1')).expect(200);
    await sendHall('fac2').expect(200);
    await request(app).post('/api/admin/free-slot-hall').set(as('admin1'))
      .send({ hallName: 'H1', date: FIELDS.date, startTime: '10:00', endTime: '11:00', userId: 'fac2' }).expect(200);
    expect(await statuses()).toEqual(['withdrawn', 'withdrawn']);
  });
});

describe('dates (Q4)', () => {
  it('60 days ahead, 7 days for student reps, never in the past or on a holiday', async () => {
    expect((await sendHall('fac1', { date: '2027-02-19' })).status).toBe(200);
    expect((await sendHall('fac1', { date: '2027-02-22' })).status).toBe(400);
    expect((await requestHall('repP1', { date: '2026-12-28' })).body.error).toMatch(/today and the next 6 days/);
    expect((await sendHall('fac1', { date: '2026-12-21', startTime: '07:00', endTime: '08:30' })).body.error).toMatch(/already started/);
    await HolidayDay.create({ date: '2026-12-25', label: 'Christmas' });
    expect((await sendHall('fac1', { date: '2026-12-25' })).body.error).toMatch(/holiday: Christmas/);
  });
});

describe('admin decisions', () => {
  it('never accepts two overlapping requests, even when accepted at the same moment', async () => {
    const [a, b] = await pendingHalls(2);
    const results = await Promise.all([setStatus(a._id, 'accepted'), setStatus(b._id, 'accepted')]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await HallRequest.countDocuments({ status: 'accepted' })).toBe(1);
  });

  it('rejects overlapping pending requests when one is accepted, and keeps others', async () => {
    const [a, , c] = await pendingHalls(3);
    await setStatus(a._id, 'accepted').expect(200);
    expect(await statuses()).toEqual(['accepted', 'rejected', 'pending']);
    await setStatus(c._id, 'accepted').expect(200);
  });

  it('only decides pending requests, and refuses new ones that overlap an accepted one', async () => {
    const [a] = await pendingHalls(1);
    await setStatus(a._id, 'accepted').expect(200);
    expect((await setStatus(a._id, 'rejected')).body.error).toMatch(/already been accepted/);
    expect((await setStatus('0123456789abcdef01234567', 'accepted')).status).toBe(404);
    expect((await requestHall('repP1', { startTime: '11:00', endTime: '11:30' })).status).toBe(409);
  });
});

describe('withdrawing (Q6)', () => {
  const withdraw = (id, userId) => request(app).post(`/api/hall-requests/${id}/withdraw`).set(as(userId));

  it('works while pending or accepted, once, and only for the requester', async () => {
    const [a] = await pendingHalls(1);
    expect((await withdraw(a._id, 'repP1')).status).toBe(404);
    await setStatus(a._id, 'accepted').expect(200);
    await withdraw(a._id, 'csea1').expect(200);
    expect((await withdraw(a._id, 'csea1')).status).toBe(409);
    await sendHall('fac1').expect(200);
  });

  it('refuses once the event has started', async () => {
    const [a] = await pendingHalls(1);
    await setStatus(a._id, 'accepted').expect(200);
    freezeTime('2026-12-23T10:30:00+05:30');
    const { token } = (await request(app).post('/api/login').send({ userId: 'csea1', password: 'Passw0rd!' })).body;
    const res = await request(app).post(`/api/hall-requests/${a._id}/withdraw`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/already started/);
  });
});
