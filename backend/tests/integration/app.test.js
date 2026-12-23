import { describe, it, expect, beforeAll, afterAll, beforeEach, vi, afterEach } from 'vitest';
import request from 'supertest';
import {
  startTestDatabase,
  clearDatabase,
  buildTestApp,
  createUser,
  cjsRequire,
  FRONTEND_ORIGIN,
} from '../helpers/testApp.js';

const logger = cjsRequire('../../src/lib/logger');
const User = cjsRequire('../../src/models/User');
const { seedInitialAdmin } = cjsRequire('../../src/db/seed');

let stopDatabase;
let app;

beforeAll(async () => {
  stopDatabase = await startTestDatabase();
});
afterAll(async () => stopDatabase?.());
beforeEach(async () => {
  await clearDatabase();
  app = buildTestApp();
});
afterEach(() => vi.restoreAllMocks());

async function loginAs(user) {
  const res = await request(app).post('/api/login').send({ userId: user.userId, password: user.password });
  expect(res.status).toBe(200);
  return res.body.token;
}

describe('health and HTTP hardening', () => {
  it('GET /health reports the database connection', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'connected' });
  });

  it('does not advertise Express and sets security headers', async () => {
    const res = await request(app).get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('allows CORS only for configured origins', async () => {
    const allowed = await request(app).get('/health').set('Origin', FRONTEND_ORIGIN);
    expect(allowed.headers['access-control-allow-origin']).toBe(FRONTEND_ORIGIN);

    const blocked = await request(app).get('/health').set('Origin', 'https://evil.example');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});

describe('POST /api/login', () => {
  it('returns a token and the user role for valid credentials', async () => {
    const user = await createUser({ userId: 'fac1', role: 'faculty' });
    const res = await request(app).post('/api/login').send({ userId: 'fac1', password: user.password });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, userId: 'fac1', role: 'faculty' });
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body).not.toHaveProperty('password');
  });

  it('gives the same 401 message for an unknown user and a wrong password', async () => {
    await createUser({ userId: 'fac1', role: 'faculty' });
    const wrongPassword = await request(app).post('/api/login').send({ userId: 'fac1', password: 'nope' });
    const unknownUser = await request(app).post('/api/login').send({ userId: 'ghost', password: 'nope' });
    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body.error).toBe(unknownUser.body.error);
  });

  it('returns 400 when fields are missing or the body is absent', async () => {
    expect((await request(app).post('/api/login').send({ userId: 'x' })).status).toBe(400);
    expect((await request(app).post('/api/login')).status).toBe(400);
  });

  it('rate-limits repeated failures for one user without counting successful logins', async () => {
    app = buildTestApp({ LOGIN_RATE_LIMIT_MAX: '3' });
    const user = await createUser({ userId: 'fac1', role: 'faculty' });

    // Successful logins are not counted.
    for (let i = 0; i < 4; i += 1) {
      expect((await request(app).post('/api/login').send(user)).status).toBe(200);
    }
    for (let i = 0; i < 3; i += 1) {
      expect((await request(app).post('/api/login').send({ userId: 'fac1', password: 'bad' })).status).toBe(401);
    }
    const blocked = await request(app).post('/api/login').send({ userId: 'fac1', password: 'bad' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS');

    // A different user from the same IP is not locked out.
    const other = await createUser({ userId: 'fac2', role: 'faculty' });
    expect((await request(app).post('/api/login').send(other)).status).toBe(200);
  });
});

describe('authentication middleware', () => {
  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/allFacilities');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('No token provided');
  });

  it('rejects a forged token', async () => {
    const res = await request(app).get('/api/allFacilities').set('Authorization', 'Bearer abc.def.ghi');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid or expired token');
  });

  it('rejects a token signed with another secret', async () => {
    const user = await createUser({ userId: 'fac1', role: 'faculty' });
    const otherApp = buildTestApp({ JWT_SECRET: 'another-secret-that-is-at-least-32-characters' });
    const foreignToken = (await request(otherApp).post('/api/login').send(user)).body.token;
    const res = await request(app).get('/api/allFacilities').set('Authorization', `Bearer ${foreignToken}`);
    expect(res.status).toBe(401);
  });

  it('rejects an expired token', async () => {
    const user = await createUser({ userId: 'fac1', role: 'faculty' });
    const shortLived = buildTestApp({ JWT_EXPIRES_IN: '1s' });
    const token = (await request(shortLived).post('/api/login').send(user)).body.token;
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const res = await request(app).get('/api/allFacilities').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('blocks non-admins from admin-only routes', async () => {
    const token = await loginAs(await createUser({ userId: 'rep1', role: 'student_rep' }));
    const res = await request(app).get('/api/users').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Admin access required');
  });
});

describe('error responses from existing routes', () => {
  it('returns 400 JSON (not an HTML stack trace) for a non-PDF upload', async () => {
    const token = await loginAs(await createUser({ userId: 'fac1', role: 'faculty' }));
    const res = await request(app)
      .post('/api/event-bookings')
      .set('Authorization', `Bearer ${token}`)
      .field('userId', 'fac1')
      .attach('pdf', Buffer.from('not a pdf'), { filename: 'notes.txt', contentType: 'text/plain' });
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(res.body).toEqual({ error: 'Only PDF files are allowed', code: 'INVALID_FILE_TYPE' });
  });

  it('returns 413 for a PDF over 2 MB', async () => {
    const token = await loginAs(await createUser({ userId: 'fac1', role: 'faculty' }));
    const res = await request(app)
      .post('/api/event-bookings')
      .set('Authorization', `Bearer ${token}`)
      .attach('pdf', Buffer.alloc(2 * 1024 * 1024 + 1), { filename: 'big.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(413);
  });

  it('rejects an invalid id before it reaches the database', async () => {
    const token = await loginAs(await createUser({ userId: 'admin1', role: 'admin' }));
    const res = await request(app)
      .put('/api/facilities/not-an-id')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookable: false });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: 'id is not a valid id', code: 'VALIDATION_ERROR' });
  });

  it('returns 409 for a duplicate facility name', async () => {
    const token = await loginAs(await createUser({ userId: 'admin1', role: 'admin' }));
    const add = () =>
      request(app).post('/api/facilities').set('Authorization', `Bearer ${token}`).send({ name: 'R101', type: 'room', capacity: 60 });
    expect((await add()).status).toBe(201);
    const dup = await add();
    expect(dup.status).toBe(409);
    expect(JSON.stringify(dup.body)).not.toMatch(/E11000/);
  });
});

describe('seedInitialAdmin', () => {
  it('creates the first admin without logging the password', async () => {
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => {});
    const result = await seedInitialAdmin({ userId: 'root', password: 'Sup3r-Secret!', email: 'root@example.test' });
    expect(result).toBe('created');
    const admin = await User.findOne({ userId: 'root' });
    expect(admin.role).toBe('admin');
    expect(admin.password).not.toBe('Sup3r-Secret!');
    expect(JSON.stringify(infoSpy.mock.calls)).not.toMatch(/Sup3r-Secret!/);
  });

  it('does nothing when an admin already exists', async () => {
    await createUser({ userId: 'existing', role: 'admin' });
    expect(await seedInitialAdmin({ userId: 'root', password: 'x', email: 'r@example.test' })).toBe('exists');
    expect(await User.countDocuments({ role: 'admin' })).toBe(1);
  });

  it('does not invent a default admin when none is configured', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => {});
    expect(await seedInitialAdmin(null)).toBe('skipped');
    expect(await User.countDocuments()).toBe(0);
  });
});
