/** scripts/migrate-phase5.js: the two hard-coded auditoriums become facilities (Q13). */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDatabase, clearDatabase, cjsRequire } from '../helpers/testApp.js';

const { migrate, DEFAULT_AUDITORIUMS } = cjsRequire('../../scripts/migrate-phase5');
const Facility = cjsRequire('../../src/models/Facility');
const AuditoriumRequest = cjsRequire('../../src/models/AuditoriumRequest');

let stopDatabase;
beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { await stopDatabase?.(); });
beforeEach(async () => {
  await clearDatabase();
  await AuditoriumRequest.create([
    { userId: 'sec1', venue: 'Tag Auditorium', date: '2027-01-05', startTime: '10:00', endTime: '11:00', eventName: 'A' },
    { userId: 'sec1', venue: 'Somewhere Else', date: '2027-01-05', startTime: '10:00', endTime: '11:00', eventName: 'B' },
  ]);
});

describe('Phase 5 migration', () => {
  it('reports without writing on a dry run', async () => {
    const report = await migrate({ apply: false });
    expect(report.created).toEqual(DEFAULT_AUDITORIUMS.map((a) => a.name));
    expect(report.requestsWithUnknownVenue).toEqual(['Somewhere Else']);
    expect(await Facility.countDocuments()).toBe(0);
  });

  it('creates the venues with their details and is safe to run again', async () => {
    await migrate({ apply: true });
    const tag = await Facility.findOne({ name: 'Tag Auditorium' }).lean();
    expect(tag).toMatchObject({ type: 'auditorium', bookable: true, location: 'Block B', capacity: 300, features: ['Projector', 'Sound System'] });
    const again = await migrate({ apply: true });
    expect(again.created).toEqual([]);
    expect(again.alreadyPresent).toHaveLength(2);
    expect(await Facility.countDocuments()).toBe(2);
  });

  it('reports a name already used by another facility type instead of changing it', async () => {
    await Facility.create({ name: 'Tag Auditorium', type: 'hall' });
    const report = await migrate({ apply: true });
    expect(report.nameTakenByOtherType).toEqual(['Tag Auditorium (hall)']);
    expect((await Facility.findOne({ name: 'Tag Auditorium' })).type).toBe('hall');
  });
});
