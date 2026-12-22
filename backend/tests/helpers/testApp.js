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

export async function createUser({ userId, password = 'Passw0rd!', role, email, ...fields }) {
  await User.create({
    userId,
    password: await bcrypt.hash(password, 4),
    role,
    email: email || `${userId}@example.test`,
    ...fields,
  });
  return { userId, password, role };
}

export { require as cjsRequire };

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
  const roles = ['admin', 'csea', 'faculty', 'student_rep'];
  const users = {};
  const tokens = {};
  for (const role of roles) {
    users[role] = await createUser({ userId: `${role.replace('_', '')}1`, role });
  }
  for (const role of roles) {
    const res = await request(app).post('/api/login').send({ userId: users[role].userId, password: users[role].password });
    tokens[role] = res.body.token;
  }
  return { users, tokens };
}


/**
 * A small campus: programs, courses, a semester (14 Dec 2026 – 30 Apr 2027), places, two faculty, two reps of
 * BE CSE Year 2 Batch P, one of Batch Q, a CSEA user and an admin, all signed in.
 * Returns { as(userId), classP, classQ, semester }.
 */
export async function createCampus(app, request) {
  const [Program, Course, Semester, Facility] = ['Program', 'Course', 'Semester', 'Facility'].map((m) => require(`../../src/models/${m}`));
  const program = await Program.create({ name: 'BE CSE', years: 4, batches: ['P', 'Q', 'N'] });
  await Program.create({ name: 'ME CSE', years: 2, batches: [] });
  await Course.create([{ code: 'CS101', name: 'DBMS' }, { code: 'CS102', name: 'Networks' }]);
  const semester = await Semester.create({ name: 'Even 2026-27', startDate: '2026-12-14', endDate: '2027-04-30' });
  await Facility.create([
    { name: 'R1', type: 'room', capacity: 60 },
    { name: 'R2', type: 'room', capacity: 40 },
    { name: 'LAB1', type: 'lab', capacity: 30 },
    { name: 'P1', type: 'projector' },
    { name: 'H1', type: 'hall', capacity: 120 },
  ]);
  const classOf = (batch) => ({ programId: program._id, year: 2, batch, classKey: `${program._id}|2|${batch}` });
  const people = [
    { userId: 'admin1', role: 'admin' },
    { userId: 'csea1', role: 'csea' },
    { userId: 'fac1', role: 'faculty', name: 'Dr. John Doe' },
    { userId: 'fac2', role: 'faculty', name: 'Dr. Jane Roe' },
    { userId: 'repP1', role: 'student_rep', ...classOf('P') },
    { userId: 'repP2', role: 'student_rep', ...classOf('P') },
    { userId: 'repQ1', role: 'student_rep', ...classOf('Q') },
  ];
  const tokens = {};
  for (const person of people) {
    const { userId, password } = await createUser(person);
    tokens[userId] = (await request(app).post('/api/login').send({ userId, password })).body.token;
  }
  return {
    as: (userId) => ({ Authorization: `Bearer ${tokens[userId]}` }),
    semester,
    program,
    classP: classOf('P').classKey,
    classQ: classOf('Q').classKey,
  };
}
