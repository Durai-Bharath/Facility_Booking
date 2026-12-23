/** Long lists come a page at a time (audit M8); the total is in X-Total-Count. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createUser, cjsRequire, FRONTEND_ORIGIN } from '../helpers/testApp.js';

const BookingHistory = cjsRequire('../../src/models/BookingHistory');
const FacilityRequest = cjsRequire('../../src/models/FacilityRequest');
const User = cjsRequire('../../src/models/User');

let stopDatabase;
let app;
let admin;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { await stopDatabase?.(); });

beforeEach(async () => {
  await clearDatabase();
  app = buildTestApp();
  await createUser({ userId: 'admin1', role: 'admin' });
  await createUser({ userId: 'fac1', role: 'faculty' });
  const fac = await User.findOne({ userId: 'fac1' });
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  await BookingHistory.insertMany(Array.from({ length: 130 }, (_, i) => ({
    userId: fac._id, userIdText: 'fac1', periodId: '1-1', usageDate: new Date('2026-12-01T00:00:00Z'),
    date: new Date(t0 + i * 60000), facility: { name: i % 2 ? 'KP101' : 'P1', type: i % 2 ? 'room' : 'projector', free: false },
  })));
  await FacilityRequest.insertMany(Array.from({ length: 7 }, (_, i) => ({
    purpose: 'event', facilityType: 'hall', userId: 'fac1', facilityName: 'H1', date: '2027-01-05', startTime: `0${i + 1}:00`.slice(-5), endTime: `1${i}:00`, eventName: `E${i}`, status: 'pending', bookedAt: new Date(t0 + i * 1000),
  })));
  admin = (await request(app).post('/api/login').send({ userId: 'admin1', password: 'Passw0rd!' })).body.token;
});

const get = (path) => request(app).get(path).set('Authorization', `Bearer ${admin}`);

describe('booking history paging', () => {
  it('returns the first 100, newest first, with the total', async () => {
    const res = await get('/api/booking-history').expect(200);
    expect(res.body).toHaveLength(100);
    expect(res.headers['x-total-count']).toBe('130');
    expect(Date.parse(res.body[0].date)).toBeGreaterThan(Date.parse(res.body[99].date));
  });

  it('pages do not overlap and cover everything', async () => {
    const first = (await get('/api/booking-history?limit=50').expect(200)).body;
    const rest = (await get('/api/booking-history?limit=500&skip=50').expect(200)).body;
    const ids = new Set([...first, ...rest].map((h) => h._id));
    expect(rest).toHaveLength(80);
    expect(ids.size).toBe(130);
  });

  it('filters by facility type on the server, and the total follows the filter', async () => {
    const res = await get('/api/booking-history?facilityType=room&limit=10').expect(200);
    expect(res.headers['x-total-count']).toBe('65');
    expect(res.body.every((h) => h.facility.type === 'room')).toBe(true);
  });

  it('refuses pages larger than 500 and bad numbers', async () => {
    await get('/api/booking-history?limit=501').expect(400);
    await get('/api/booking-history?skip=-1').expect(400);
    await get('/api/booking-history?limit=abc').expect(400);
  });
});

describe('hall request history paging', () => {
  it('pages and counts', async () => {
    const res = await get('/api/requests/filter?limit=3&skip=3').expect(200);
    expect(res.body.map((r) => r.eventName)).toEqual(['E3', 'E2', 'E1']);
    expect(res.headers['x-total-count']).toBe('7');
  });
});

it('lets the frontend read the total across origins', async () => {
  const res = await get('/api/booking-history?limit=1').set('Origin', FRONTEND_ORIGIN).expect(200);
  expect(res.headers['access-control-expose-headers']).toMatch(/X-Total-Count/i);
});
