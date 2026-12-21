/**
 * Supporting PDFs (audit M8, H1): lists never carry the file; it is downloaded on its own,
 * by the admin or by the requester only.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createUser, cjsRequire } from '../helpers/testApp.js';

const HallRequest = cjsRequire('../../src/models/HallRequest');
const AuditoriumRequest = cjsRequire('../../src/models/AuditoriumRequest');

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n');
let stopDatabase;
let app;
let hall;
let audi;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { await stopDatabase?.(); });

beforeEach(async () => {
  await clearDatabase();
  app = buildTestApp();
  await createUser({ userId: 'admin1', role: 'admin' });
  await createUser({ userId: 'fac1', role: 'faculty' });
  await createUser({ userId: 'fac2', role: 'faculty' });
  const base = { userId: 'fac1', date: '2027-01-05', startTime: '09:00', endTime: '10:00', eventName: 'Talk', status: 'pending', pdf: { data: PDF, contentType: 'application/pdf' } };
  hall = await HallRequest.create({ ...base, hallName: 'H1' });
  audi = await AuditoriumRequest.create({ ...base, venue: 'Main' });
});

const tokenOf = async (userId) => (await request(app).post('/api/login').send({ userId, password: 'Passw0rd!' })).body.token;
const get = async (path, userId) => request(app).get(path).set('Authorization', `Bearer ${await tokenOf(userId)}`).buffer(true).parse((res, cb) => { const chunks = []; res.on('data', (c) => chunks.push(c)); res.on('end', () => cb(null, Buffer.concat(chunks))); });

describe('request lists', () => {
  it.each(['/api/hall-requests', '/api/audi-requests', '/api/hall-requests/filter'])('%s says hasPdf but sends no file', async (path) => {
    const res = await request(app).get(path).set('Authorization', `Bearer ${await tokenOf('admin1')}`).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ eventName: 'Talk', hasPdf: true });
    expect(res.body[0]).not.toHaveProperty('pdf');
  });
});

describe('downloading the PDF', () => {
  it.each([['hall', () => hall], ['audi', () => audi]])('%s: the admin and the requester get the file', async (kind, doc) => {
    for (const userId of ['admin1', 'fac1']) {
      const res = await get(`/api/${kind}-requests/${doc()._id}/pdf`, userId);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(res.body.equals(PDF)).toBe(true);
    }
  });

  it("another user's request is a 404, the same as a missing one", async () => {
    const theirs = await get(`/api/hall-requests/${hall._id}/pdf`, 'fac2');
    const missing = await get('/api/hall-requests/0123456789abcdef01234567/pdf', 'fac2');
    expect(theirs.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(JSON.parse(theirs.body)).toEqual(JSON.parse(missing.body));
  });

  it('rejects an invalid id', async () => {
    expect((await get('/api/audi-requests/not-an-id/pdf', 'admin1')).status).toBe(400);
  });
});
