/** scripts/migrate-event-bookings.js on data shaped like the previous version. */
import { it, expect, beforeAll, afterAll } from 'vitest';
import { startTestDatabase, cjsRequire } from '../helpers/testApp.js';

const mongoose = cjsRequire('mongoose');
const { migrate } = cjsRequire('../../scripts/migrate-event-bookings.js');
const FacilityRequest = cjsRequire('../../src/models/FacilityRequest');

let stopDatabase;
const col = (name) => mongoose.connection.db.collection(name);

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { await stopDatabase?.(); });

it('moves hall requests with their PDFs, drops the old marks, and can run again', async () => {
  const pdf = { data: Buffer.from('%PDF'), contentType: 'application/pdf' };
  await col('facilities').insertOne({ name: 'H1', type: 'hall' });
  await col('hallrequests').insertMany([
    { userId: 'csea1', hallName: 'H1', date: '2026-12-23', startTime: '10:00', endTime: '11:00', eventName: 'Talk', status: 'accepted', pdf, bookedAt: new Date(), __v: 0 },
    { userId: 'fac1', hallName: 'Gone', date: '2026-12-24', startTime: '10:00', endTime: '11:00', eventName: 'Quiz', status: 'rejected', bookedAt: new Date(), __v: 0 },
  ]);
  await col('classcancellations').insertMany([{ date: '2026-12-23', reason: 'booked' }, { date: '2026-12-24', reason: 'freed' }]);

  expect(await migrate()).toEqual({ apply: false, hallRequestsMoved: 2, bookedMarksDeleted: 1 });
  expect(await col('hallrequests').countDocuments()).toBe(2);

  await migrate({ apply: true });
  const moved = await FacilityRequest.find().sort({ date: 1 });
  expect(moved.map((r) => [r.purpose, r.facilityName, r.facilityType, r.eventName, r.status])).toEqual([['event', 'H1', 'hall', 'Talk', 'accepted'], ['event', 'Gone', 'hall', 'Quiz', 'rejected']]);
  expect(moved[0].pdf.data.toString()).toBe('%PDF');
  expect(await col('classcancellations').distinct('reason')).toEqual(['freed']);
  expect(await migrate({ apply: true })).toEqual({ apply: true, hallRequestsMoved: 0, bookedMarksDeleted: 0 });
  expect(await FacilityRequest.countDocuments()).toBe(2);
});
