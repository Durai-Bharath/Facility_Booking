// Shared helpers for integration tests: an isolated in-memory MongoDB and an app instance.
import { createRequire } from 'node:module';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { vi } from 'vitest';

// Application code is CommonJS; load it through Node's own require so every test shares one module instance.
const require = createRequire(import.meta.url);
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { buildConfig } = require('../../src/config');
const { createApp } = require('../../src/app');
const User = require('../../src/models/User');

export const TEST_JWT_SECRET = 'test-secret-that-is-at-least-32-characters-long';
export const FRONTEND_ORIGIN = 'http://localhost:5173';

export function makeTestConfig(overrides = {}) {
  return buildConfig({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://unused-in-unit-tests/db',
    JWT_SECRET: TEST_JWT_SECRET,
    CORS_ORIGINS: FRONTEND_ORIGIN,
    ...overrides,
  });
}

/** Start an in-memory MongoDB and connect mongoose to it. Returns a stop() function. */
export async function startTestDatabase() {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { dbName: 'facility_booking_test' });
  // Unique indexes (e.g. one booking per slot) must exist before tests rely on them.
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
  return async function stop() {
    await mongoose.disconnect();
    await mongod.stop();
  };
}

export async function clearDatabase() {
  const { collections } = mongoose.connection;
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})));
}

export function buildTestApp(overrides) {
  return createApp(makeTestConfig(overrides));
}

export async function createUser({ userId, password = 'Passw0rd!', role, email }) {
  await User.create({
    userId,
    password: await bcrypt.hash(password, 4),
    role,
    email: email || `${userId}@example.test`,
  });
  return { userId, password, role };
}

export { require as cjsRequire };

const schedule = require('../../src/services/schedule');
const campusTime = require('../../src/lib/campusTime');

/** Generate week views and class reservations for the current week. */
export async function ensureWeektablesForAllUsers() {
  return schedule.ensureWeeks(campusTime.todayStr());
}

/**
 * Freeze the clock (Date only; timers keep running) at an instant, e.g. '2026-12-21T08:00:00+05:30'.
 * Booking rules depend on "now", so tests pin it. Call unfreezeTime() in afterAll.
 */
export function freezeTime(iso) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(iso));
}

export function unfreezeTime() {
  vi.useRealTimers();
}

/** Create one user per role and log each in. Returns { tokens, users } keyed by role. */
export async function createRoleUsers(app, request) {
  const roles = ['admin', 'secretary', 'faculty', 'student_rep', 'student'];
  const users = {};
  const tokens = {};
  for (const role of roles) {
    users[role] = await createUser({ userId: `${role.replace('_', '')}1`, role });
  }
  await ensureWeektablesForAllUsers();
  for (const role of roles) {
    const res = await request(app).post('/api/login').send({ userId: users[role].userId, password: users[role].password });
    tokens[role] = res.body.token;
  }
  return { users, tokens };
}

