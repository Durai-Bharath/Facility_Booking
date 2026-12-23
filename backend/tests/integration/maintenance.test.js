/** Facilities closed for maintenance, and the reason an admin gives for a decision (docs/DECISIONS.md). */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { startTestDatabase, clearDatabase, buildTestApp, createCampus, cjsRequire, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const Facility = cjsRequire('../../src/models/Facility');

const [WED, THU, NEXT_WED] = ['2026-12-23', '2026-12-24', '2026-12-30'];
const PDF = Buffer.from('%PDF-1.4\n%EOF\n');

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
const idOf = async (name) => String((await Facility.findOne({ name }))._id);
const close = async (name, fields = {}) => call('admin1', 'post', `/facilities/${await idOf(name)}/maintenance`, { from: WED, to: THU, reason: 'AC repair', ...fields });
const book = (userId, fields) => call(userId, 'post', '/bookings', { date: WED, periodNo: 1, facilityName: 'R1', ...fields });
const event = (userId, fields) => request(app).post('/api/event-bookings').set(campus.as(userId))
  .field({ facilityName: 'R1', date: WED, startTime: '10:00', endTime: '11:00', eventName: 'Talk', ...fields })
  .attach('pdf', PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
const addClass = async (fields = {}) => (await call('repP1', 'post', '/timetable/entries', {
  semesterId: campus.semester._id, day: 3, periodNo: 4, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R1', ...fields,
}).expect(201)).body.entry._id;

describe('closing a facility', () => {
  it('refuses new bookings, events, requests and class dates on those days only, with the reason', async () => {
    expect((await close('R1')).status).toBe(201);
    expect((await close('H1')).status).toBe(201);
    for (const userId of ['fac1', 'admin1']) {
      const res = await book(userId).expect(409);
      expect(res.body).toMatchObject({ code: 'MAINTENANCE', error: `R1 is closed for maintenance from ${WED} to ${THU}: AC repair` });
    }
    await event('fac1').expect(409);
    await event('csea1').expect(409);
    await call('repP1', 'post', '/class-requests', { date: WED, periodNo: 1, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'H1' }).expect(409);
    await book('fac1', { date: '2026-12-22' }).expect(201);
    await book('fac1', { facilityName: 'R2' }).expect(201);
  });

  it('keeps what is planned there and reports it; a pending request can then not be accepted', async () => {
    await addClass();
    await book('fac2').expect(201);
    await event('csea1').expect(201);
    const { body } = await close('R1', { to: NEXT_WED });
    expect(body.emailed).toBe(false); // mail is off
    expect(body.affected.bookings).toEqual([{ date: WED, periodNo: 1, bookedByName: 'Dr. Jane Roe' }]);
    expect(body.affected.requests).toMatchObject([{ date: WED, startTime: '10:00', title: 'Talk', status: 'pending', userName: 'csea1' }]);
    expect(body.affected.classes).toMatchObject([{ courseCode: 'CS101', periodNo: 4, dates: [WED, NEXT_WED] }]);

    expect((await call('fac2', 'get', `/my-day?date=${WED}`)).body.items).toHaveLength(1);
    const [pending] = (await call('admin1', 'get', '/requests?status=pending')).body;
    await call('admin1', 'post', `/requests/${pending._id}/status`, { status: 'accepted' }).expect(409);
    expect((await call('admin1', 'get', '/requests')).body[0].status).toBe('pending');
  });

  it('a weekly class goes without its room on those dates and may book another', async () => {
    const id = await addClass();
    await close('R1');
    const [cls] = (await call('repP1', 'get', `/my-day?date=${WED}`)).body.items;
    expect(cls).toMatchObject({ status: 'closed', canFree: false, closed: [{ name: 'R1', reason: 'AC repair' }] });
    const dates = (await call('repP1', 'get', `/timetable/entries/${id}/dates`)).body;
    expect(dates.slice(0, 2)).toEqual([{ date: WED, status: 'closed' }, { date: NEXT_WED, status: 'on' }]);

    const options = (await call('repP1', 'get', `/timetable/options?date=${WED}&periodNo=4`)).body;
    expect(options.places.find((p) => p.name === 'R1')).toMatchObject({ closed: 'AC repair', usedBy: null });
    expect(options.places.find((p) => p.name === 'R2').closed).toBeNull();
    await book('repP1', { periodNo: 4, facilityName: 'R2', courseCode: 'CS101', facultyId: 'fac1' }).expect(201);
  });

  it('closed equipment is left out of a class that otherwise takes place; a freed class cannot be restored into a closed room', async () => {
    const id = await addClass({ equipment: ['P1'] });
    await call('fac1', 'post', `/timetable/entries/${id}/free`, { date: NEXT_WED }).expect(200);
    await close('P1');
    const [cls] = (await call('fac1', 'get', `/my-day?date=${WED}`)).body.items;
    expect(cls).toMatchObject({ status: 'on', closed: [{ name: 'P1' }] });
    await close('R1', { from: NEXT_WED, to: NEXT_WED, reason: 'Painting' });
    expect((await call('fac1', 'get', `/my-day?date=${NEXT_WED}`)).body.items[0].canRestore).toBe(false);
    const res = await call('fac1', 'post', `/timetable/entries/${id}/restore`, { date: NEXT_WED }).expect(409);
    expect(res.body.error).toBe(`R1 is closed for maintenance on ${NEXT_WED}: Painting`);
  });

  it('refuses past, reversed and overlapping dates and a missing reason; removing it opens the facility again', async () => {
    expect((await close('R1', { from: '2026-12-20' })).status).toBe(400);
    expect((await close('R1', { from: THU, to: WED })).status).toBe(400);
    expect((await close('R1', { reason: ' ' })).status).toBe(400);
    const { facility } = (await close('R1')).body;
    expect((await close('R1', { from: THU, to: NEXT_WED })).status).toBe(409);
    const path = `/facilities/${facility._id}/maintenance/${facility.maintenance[0]._id}`;
    expect((await call('admin1', 'delete', path).expect(200)).body.maintenance).toEqual([]);
    await call('admin1', 'delete', path).expect(404);
    await book('fac1').expect(201);
  });

  it('stays with the facility when it is edited', async () => {
    await close('R1');
    await call('admin1', 'put', `/facilities/${await idOf('R1')}`, { name: 'R1 New', capacity: 70 }).expect(200);
    await book('fac1', { facilityName: 'R1 New' }).expect(409);
  });
});

describe('reasons', () => {
  const mine = async (userId) => (await call(userId, 'get', '/requests')).body;

  it('are optional and shown to the requester', async () => {
    const first = (await event('csea1')).body.id;
    const second = (await event('csea1', { startTime: '13:00', endTime: '14:00', eventName: 'Quiz' })).body.id;
    await call('admin1', 'post', `/requests/${first}/status`, { status: 'rejected', reason: '  Exam week ' }).expect(200);
    await call('admin1', 'post', `/requests/${second}/status`, { status: 'rejected' }).expect(200);
    const [quiz, talk] = await mine('csea1');
    expect(talk).toMatchObject({ status: 'rejected', decisionReason: 'Exam week' });
    expect(quiz).not.toHaveProperty('decisionReason');
    await call('admin1', 'post', `/requests/${first}/status`, { status: 'rejected', reason: 'x'.repeat(301) }).expect(400);
  });

  it('an automatic rejection says why', async () => {
    await event('csea1');
    await event('fac1').expect(201);
    expect((await mine('csea1'))[0]).toMatchObject({ status: 'rejected', decisionReason: expect.stringMatching(/booked by someone else/) });
  });
});
