/** Facility types the admin adds, and how each kind is booked (docs/DECISIONS.md). */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createCampus, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const WED = '2026-12-23';
let stopDatabase;
let app;
let campus;

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });
beforeEach(async () => {
  freezeTime('2026-12-21T08:00:00+05:30');
  await clearDatabase();
  app = buildTestApp();
  campus = await createCampus(app, request);
});

const call = (userId, method, path, body) => {
  const req = request(app)[method](`/api${path}`).set(campus.as(userId));
  return body ? req.send(body) : req;
};
const addType = (name, kind) => call('admin1', 'post', '/facility-types', { name, kind });
const addFacility = (name, type, capacity) => call('admin1', 'post', '/facilities', { name, type, ...(capacity && { capacity }) });
const book = (userId, facilityName, type, periodNo = 4) => call(userId, 'post', '/bookings', { date: WED, periodNo, facilityName, type });

describe('managing types', () => {
  it('lists the built-in types first, then the added ones', async () => {
    const { key } = (await addType('Smart Board', 'equipment').expect(201)).body;
    expect(key).toBe('smart-board');
    const list = (await call('repP1', 'get', '/facility-types').expect(200)).body;
    expect(list.map((t) => [t.key, t.kind, t.builtIn])).toEqual([
      ['room', 'place', true], ['lab', 'place', true], ['projector', 'equipment', true], ['hall', 'hall', true],
      ['smart-board', 'equipment', false],
    ]);
  });

  it('refuses a name that is taken, ignoring case, and an unknown kind', async () => {
    await addType('Smart Board', 'equipment').expect(201);
    for (const name of ['smart board', 'CLASSROOM', 'Lab']) expect((await addType(name, 'place')).status).toBe(409);
    expect((await addType('Bus', 'vehicle')).status).toBe(400);
  });

  it('renames without touching facilities, and deletes only when unused', async () => {
    const { _id } = (await addType('Smart Board', 'equipment').expect(201)).body;
    const board = (await addFacility('SB1', 'smart-board').expect(201)).body;
    await call('admin1', 'put', `/facility-types/${_id}`, { name: 'Interactive Board' }).expect(200);
    await book('fac1', 'SB1', 'smart-board').expect(201);
    const refused = await call('admin1', 'delete', `/facility-types/${_id}`);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'TYPE_IN_USE', error: expect.stringContaining('1 facility has this type') });
    expect((await addType('Smart Board', 'equipment').expect(201)).body.key).toBe('smart-board-2');

    const [booking] = (await call('admin1', 'get', `/admin/usage-status?date=${WED}`)).body.SB1.usage;
    await call('admin1', 'delete', `/bookings/${booking.id}`).expect(200);
    await call('admin1', 'delete', `/facilities/${board._id}`).expect(200);
    await call('admin1', 'delete', `/facility-types/${_id}`).expect(200);
  });

  it('a facility needs an existing type, and seats unless it is equipment', async () => {
    await addType('Smart Board', 'equipment').expect(201);
    await addType('Tutorial Room', 'place').expect(201);
    expect((await addFacility('X', 'nope', 5)).body.error).toMatch(/no facility type/);
    expect((await addFacility('SB1', 'smart-board', 5)).body.error).toMatch(/has no capacity/);
    expect((await addFacility('T1', 'tutorial-room')).body.error).toMatch(/capacity/);
  });
});

describe('booking added types', () => {
  it('a place counts as your one room, and can be used in class timetables', async () => {
    await addType('Tutorial Room', 'place').expect(201);
    await addFacility('T1', 'tutorial-room', 20).expect(201);
    await book('csea1', 'T1', 'tutorial-room').expect(201);
    expect((await book('csea1', 'R1', 'room')).status).toBe(409);

    const at = `semesterId=${campus.semester._id}&day=3&periodNo=5`;
    const { places } = (await call('admin1', 'get', `/timetable/options?${at}`).expect(200)).body;
    expect(places.map((p) => p.name)).toEqual(['LAB1', 'R1', 'R2', 'T1']);
    await call('admin1', 'post', '/timetable/entries', {
      semesterId: campus.semester._id, classKey: campus.classP, day: 3, periodNo: 5, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'T1',
    }).expect(201);
    expect((await book('csea1', 'T1', 'tutorial-room', 5)).status).toBe(409);
  });

  it('equipment is one of each type per period, next to a room', async () => {
    await addType('Smart Board', 'equipment').expect(201);
    await addFacility('SB1', 'smart-board').expect(201);
    await addFacility('SB2', 'smart-board').expect(201);
    await book('fac1', 'R1', 'room').expect(201);
    await book('fac1', 'P1', 'projector').expect(201);
    await book('fac1', 'SB1', 'smart-board').expect(201);
    expect((await book('fac1', 'SB2', 'smart-board')).body.error).toBe('You already have a smart board in this period');
  });

  it('a hall is booked for a time range: directly by faculty, by request for others', async () => {
    await addType('Conference Hall', 'hall').expect(201);
    const hall = (await addFacility('C1', 'conference-hall', 50).expect(201)).body;
    expect((await book('fac1', 'C1', 'conference-hall')).body.error).toMatch(/time range/);
    const send = (userId) => request(app).post('/api/hall-request').set(campus.as(userId))
      .field({ hallName: 'C1', date: WED, startTime: '10:00', endTime: '11:00', eventName: 'Talk' });
    expect((await send('csea1')).body.error).toMatch(/PDF is required/);
    expect((await send('fac1').expect(200)).body.status).toBe('accepted');
    expect((await call('csea1', 'get', `/admin/usage-status?date=${WED}`)).body.C1.type).toBe('conference-hall');
    expect((await call('admin1', 'delete', `/facilities/${hall._id}`)).body.code).toBe('FACILITY_IN_USE');
  });
});
