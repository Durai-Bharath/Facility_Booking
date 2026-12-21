/**
 * Role matrix: every endpoint × every role, checked against docs/DECISIONS.md.
 * Requests use empty or minimal input, so an allowed role gets past the permission check
 * (typically ending in 400/404 from validation) while a denied role gets 403. Nothing is modified.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { startTestDatabase, buildTestApp, createRoleUsers } from '../helpers/testApp.js';

import { MATRIX, ALL } from '../helpers/permissionMatrix.js';

let stopDatabase;
let app;
let tokens;

beforeAll(async () => {
  stopDatabase = await startTestDatabase();
  app = buildTestApp();
  ({ tokens } = await createRoleUsers(app, request));
});
afterAll(async () => stopDatabase?.());

function call(method, path, token) {
  const req = request(app)[method](path);
  if (token) req.set('Authorization', `Bearer ${token}`);
  return ['post', 'put', 'patch'].includes(method) ? req.send({}) : req;
}

describe('every endpoint requires authentication', () => {
  it.each(MATRIX.map(([method, path]) => [method.toUpperCase(), path]))('%s %s → 401 without a token', async (method, path) => {
    const res = await call(method.toLowerCase(), path);
    expect(res.status).toBe(401);
  });
});

describe('role permissions match docs/DECISIONS.md', () => {
  const cases = MATRIX.flatMap(([method, path, allowed]) =>
    ALL.map((role) => [role, method.toUpperCase(), path, allowed.includes(role)]),
  );

  it.each(cases)('%s %s %s → allowed: %s', async (role, method, path, allowed) => {
    const res = await call(method.toLowerCase(), path, tokens[role]);
    if (allowed) {
      expect([401, 403]).not.toContain(res.status);
    } else {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
  });
});
