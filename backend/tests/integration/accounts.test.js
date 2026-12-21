/**
 * Passwords (docs/DECISIONS.md Q14): users change their own; the admin sets a new one for others.
 * Either way, sessions issued before the change stop working.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createUser, freezeTime, unfreezeTime, cjsRequire, TEST_JWT_SECRET } from '../helpers/testApp.js';

const jwt = cjsRequire('jsonwebtoken');

let stopDatabase;
let app;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });

beforeEach(async () => {
  freezeTime('2026-12-21T08:00:00+05:30');
  await clearDatabase();
  app = buildTestApp();
  await createUser({ userId: 'admin1', role: 'admin', password: 'AdminPass1' });
  await createUser({ userId: 'fac1', role: 'faculty', password: 'OldPass1' });
});

const login = (userId, password) => request(app).post('/api/login').send({ userId, password });
const bearer = (token) => ({ Authorization: `Bearer ${token}` });
const later = (seconds) => freezeTime(new Date(Date.parse('2026-12-21T08:00:00+05:30') + seconds * 1000).toISOString());

describe('changing your own password', () => {
  it('requires the current password; a wrong one is a 400 (not a sign-out)', async () => {
    const { token } = (await login('fac1', 'OldPass1')).body;
    const res = await request(app).post('/api/account/password').set(bearer(token))
      .send({ currentPassword: 'nope', newPassword: 'NewPass1' }).expect(400);
    expect(res.body).toMatchObject({ code: 'WRONG_PASSWORD', error: 'Your current password is incorrect' });
    await login('fac1', 'OldPass1').expect(200);
  });

  it('switches the password, keeps this session and signs out the others', async () => {
    const other = (await login('fac1', 'OldPass1')).body.token;
    const current = (await login('fac1', 'OldPass1')).body.token;
    later(5);
    const res = await request(app).post('/api/account/password').set(bearer(current))
      .send({ currentPassword: 'OldPass1', newPassword: 'NewPass1' }).expect(200);
    expect(res.body.token).toEqual(expect.any(String));

    await request(app).get('/api/weekperiod-details').set(bearer(res.body.token)).expect(200);
    const stale = await request(app).get('/api/weekperiod-details').set(bearer(other)).expect(401);
    expect(stale.body).toMatchObject({ code: 'PASSWORD_CHANGED', error: 'Your password was changed. Please sign in again.' });
    await login('fac1', 'OldPass1').expect(401);
    await login('fac1', 'NewPass1').expect(200);
  });

  it('validates the new password', async () => {
    const { token } = (await login('fac1', 'OldPass1')).body;
    for (const newPassword of ['', 'x'.repeat(73)]) {
      await request(app).post('/api/account/password').set(bearer(token)).send({ currentPassword: 'OldPass1', newPassword }).expect(400);
    }
  });
});

describe('admin password reset', () => {
  it('sets a new password and signs the user out everywhere', async () => {
    const admin = (await login('admin1', 'AdminPass1')).body.token;
    const facSession = (await login('fac1', 'OldPass1')).body.token;
    later(5);
    const res = await request(app).post('/api/users/fac1/password').set(bearer(admin)).send({ newPassword: 'Reset123' }).expect(200);
    expect(res.body.message).toMatch(/New password set for fac1/);
    await request(app).get('/api/weekperiod-details').set(bearer(facSession)).expect(401);
    await login('fac1', 'Reset123').expect(200);
  });

  it('refuses the admin own account and unknown users', async () => {
    const admin = (await login('admin1', 'AdminPass1')).body.token;
    const own = await request(app).post('/api/users/admin1/password').set(bearer(admin)).send({ newPassword: 'x1' }).expect(400);
    expect(own.body.code).toBe('OWN_ACCOUNT');
    await request(app).post('/api/users/ghost/password').set(bearer(admin)).send({ newPassword: 'x1' }).expect(404);
  });

  it('is admin-only', async () => {
    const fac = (await login('fac1', 'OldPass1')).body.token;
    await request(app).post('/api/users/admin1/password').set(bearer(fac)).send({ newPassword: 'x1' }).expect(403);
  });
});

describe('why a session ended (401 codes the frontend explains)', () => {
  it('a bad token is UNAUTHORIZED; a deleted account is ACCOUNT_REMOVED', async () => {
    const bad = await request(app).get('/api/weekperiod-details').set(bearer('not-a-token')).expect(401);
    expect(bad.body.code).toBe('UNAUTHORIZED');

    const admin = (await login('admin1', 'AdminPass1')).body.token;
    const facSession = (await login('fac1', 'OldPass1')).body.token;
    await request(app).delete('/api/users/fac1').set(bearer(admin)).expect(200);
    const gone = await request(app).get('/api/weekperiod-details').set(bearer(facSession)).expect(401);
    expect(gone.body).toMatchObject({ code: 'ACCOUNT_REMOVED', error: 'Your account no longer exists' });
  });

  it('only HS256 tokens are accepted, even when signed with the right secret', async () => {
    const forged = jwt.sign({ userId: 'admin1', role: 'admin' }, TEST_JWT_SECRET, { algorithm: 'HS512' });
    const res = await request(app).get('/api/users').set(bearer(forged)).expect(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
    const genuine = (await login('admin1', 'AdminPass1')).body.token;
    expect(JSON.parse(Buffer.from(genuine.split('.')[0], 'base64url')).alg).toBe('HS256');
  });
});
