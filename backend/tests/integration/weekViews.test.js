/** Week views are written in batches through the driver (Phase 7); they must read back as before. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startTestDatabase, createUser, cjsRequire, freezeTime, unfreezeTime } from '../helpers/testApp.js';

const schedule = cjsRequire('../../src/services/schedule');
const Weektable = cjsRequire('../../src/models/Weektable');

let stopDatabase;
beforeAll(async () => {
  freezeTime('2026-12-21T08:00:00+05:30');
  stopDatabase = await startTestDatabase();
  for (let i = 0; i < 12; i++) await createUser({ userId: `stu${i}`, role: 'student' });
});
afterAll(async () => { unfreezeTime(); await stopDatabase?.(); });

describe('week view generation', () => {
  it('two generations at once leave exactly one complete view per user per week', async () => {
    await Promise.all([schedule.ensureWeeks('2027-01-08'), schedule.ensureWeeks('2027-01-08')]);
    const views = await Weektable.find({}).lean();
    expect(views).toHaveLength(12 * 3);
    expect(new Set(views.map((v) => `${v.userId}|${v.weekStart.toISOString()}`)).size).toBe(36);

    const doc = await Weektable.findOne({ userId: 'stu0' }).sort({ weekStart: 1 });
    expect(doc.weekStart.toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(doc.periods).toHaveLength(40);
    expect(doc.periods[0].toObject()).toMatchObject({
      periodNo: 1, day: 1, periodId: '1-1', free: true, roomNo: '', lab: '', projector: '', ownBookings: [],
    });
    expect(doc.validateSync()).toBeUndefined();
  });
});
