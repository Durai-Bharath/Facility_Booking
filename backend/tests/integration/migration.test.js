/**
 * scripts/migrate-phase3.js against data shaped like the pre-Phase-3 code left it.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startTestDatabase, cjsRequire, freezeTime, unfreezeTime, createUser } from '../helpers/testApp.js';

const mongoose = cjsRequire('mongoose');
const { migrate } = cjsRequire('../../scripts/migrate-phase3');
const User = cjsRequire('../../src/models/User');
const Reservation = cjsRequire('../../src/models/Reservation');
const Weektable = cjsRequire('../../src/models/Weektable');
const Period = cjsRequire('../../src/models/Period');
const Timetable = cjsRequire('../../src/models/Timetable');
const BookingHistory = cjsRequire('../../src/models/BookingHistory');
const { PERIOD_TIMES } = cjsRequire('../../src/services/schedule');

let stopDatabase;
const db = () => mongoose.connection.db;

// Legacy values: midnight in the server's zone. An IST server stored Monday 21 Dec as 20 Dec 18:30 UTC.
const LEGACY_MONDAY_IST_SERVER = new Date('2026-12-20T18:30:00Z');
const LEGACY_MONDAY_UTC_SERVER = new Date('2026-12-21T00:00:00Z');

function legacyPeriods(overrides) {
  const periods = [];
  for (let day = 1; day <= 5; day += 1) {
    for (let periodNo = 1; periodNo <= 8; periodNo += 1) {
      periods.push({
        periodNo, day, periodId: `${periodNo}-${day}`, free: true, roomNo: '', courseCode: '', staffName: '', lab: '', projector: '',
        ...PERIOD_TIMES[periodNo - 1],
        ...(overrides[`${periodNo}-${day}`] || {}),
      });
    }
  }
  return periods;
}

beforeAll(async () => {
  stopDatabase = await startTestDatabase();
  freezeTime('2026-12-21T08:00:00+05:30');

  await createUser({ userId: 'fac1', role: 'faculty' });
  const booker = await User.findOne({ userId: 'fac1' });
  await createUser({ userId: 'fac2', role: 'faculty' });
  const second = await User.findOne({ userId: 'fac2' });

  // fac1 teaches CS101 in R101 on Wednesday period 2
  const classPeriods = await Period.insertMany(
    legacyPeriods({ '2-3': { free: false, roomNo: 'R101', courseCode: 'CS101', staffName: 'Dr F' } }).map(({ projector: _projector, ...p }) => p),
  );
  await Timetable.create({ userId: 'fac1', periods: classPeriods.map((p) => p._id) });
  await db().collection('periods').insertOne({ periodNo: 1, day: 1, periodId: '1-1', startTime: '08:30', endTime: '09:20' }); // orphan

  // Legacy week views: fac1 has its class plus a booked R102 on Thursday period 3; stored twice (duplicate).
  await Weektable.collection.dropIndexes().catch(() => {});
  const fac1View = legacyPeriods({
    '2-3': { free: false, roomNo: 'R101', courseCode: 'CS101', staffName: 'Dr F', projector: 'P1' },
    '3-4': { free: false, roomNo: 'R102' },
  });
  await db().collection('weektables').insertMany([
    { userId: 'fac1', weekStart: LEGACY_MONDAY_IST_SERVER, periods: fac1View },
    { userId: 'fac1', weekStart: LEGACY_MONDAY_UTC_SERVER, periods: fac1View },
    { userId: 'fac2', weekStart: LEGACY_MONDAY_IST_SERVER, periods: legacyPeriods({ '3-4': { free: false, roomNo: 'R102' } }) },
  ]);

  // Legacy history: fac1 booked R102 and P1; a Saturday booking that was later freed, and one still booked.
  await db().collection('bookinghistories').insertMany([
    { userId: booker._id, periodId: '3-4', facility: { name: 'R102', type: 'room', free: false }, usageDate: new Date('2026-12-23T18:30:00Z'), date: new Date('2026-12-20T10:00:00Z') },
    // the old race: fac2 booked the same slot a moment later
    { userId: second._id, periodId: '3-4', facility: { name: 'R102', type: 'room', free: false }, usageDate: new Date('2026-12-24T00:00:00Z'), date: new Date('2026-12-20T10:00:01Z') },
    { userId: booker._id, periodId: '2-3', facility: { name: 'P1', type: 'projector', free: false }, usageDate: new Date('2026-12-22T18:30:00Z'), date: new Date('2026-12-20T10:01:00Z') },
    { userId: booker._id, periodId: '1-6', facility: { name: 'R101', type: 'room', free: false }, usageDate: new Date('2026-12-25T18:30:00Z'), date: new Date('2026-12-20T10:02:00Z') },
    { userId: booker._id, periodId: '2-6', facility: { name: 'R101', type: 'room', free: false }, usageDate: new Date('2026-12-25T18:30:00Z'), date: new Date('2026-12-20T10:03:00Z') },
    { userId: booker._id, periodId: '2-6', facility: { name: 'R101', type: 'room', free: true }, usageDate: new Date('2026-12-25T18:30:00Z'), date: new Date('2026-12-20T10:04:00Z') },
  ]);

  await db().collection('hallrequests').insertMany([
    { userId: 'fac1', hallName: 'H1', date: '2027-01-05', startTime: '10:00', endTime: '12:00', eventName: 'A', status: 'accepted' },
    { userId: 'fac2', hallName: 'H1', date: '2027-01-05', startTime: '11:00', endTime: '13:00', eventName: 'B', status: 'accepted' },
    { userId: 'fac2', hallName: 'H1', date: '2027-01-06', startTime: '11:00', endTime: '13:00', eventName: 'C', status: 'Accepted' },
  ]);
});

afterAll(async () => {
  unfreezeTime();
  await stopDatabase?.();
});

describe('Phase 3 migration', () => {
  let dryRun;

  it('reports without writing anything in a dry run', async () => {
    const before = await db().collection('weektables').find().toArray();
    dryRun = await migrate({ apply: false, log: () => {} });
    expect(await db().collection('weektables').find().toArray()).toEqual(before);
    expect(await Reservation.countDocuments()).toBe(0);

    expect(dryRun.weektablesMerged).toBe(1);
    expect(dryRun.weektablesNormalized).toBe(2);
    expect(dryRun.historyUserIdFilled).toBe(6);
    expect(dryRun.orphanPeriods).toBe(1);
    expect(dryRun.overlappingAccepted).toHaveLength(1);
    expect(dryRun.unknownRequestStatuses).toEqual([expect.objectContaining({ status: 'Accepted' })]);
    // R102 on Thursday period 3 is still held by both: an existing double booking, the earlier one is kept.
    expect(dryRun.doubleBookedSlots).toEqual([
      { facilityName: 'R102', date: '2026-12-24', periodNo: 3, kept: 'fac1', alsoBookedBy: ['fac2'] },
    ]);
  });

  it('applies the migration', async () => {
    const report = await migrate({ apply: true, log: () => {} });
    expect(report.bookingReservations).toBe(dryRun.bookingReservations);

    const bookings = await Reservation.find({ source: 'booking' }).sort({ date: 1, periodNo: 1 }).lean();
    expect(bookings.map((r) => [r.facilityName, r.date, r.periodNo, r.bookedBy])).toEqual([
      ['P1', '2026-12-23', 2, 'fac1'],
      ['R102', '2026-12-24', 3, 'fac1'],
      ['R101', '2026-12-26', 1, 'fac1'],
    ]);
    expect(bookings[0]).toMatchObject({ facultyId: 'fac1', courseCode: 'CS101' }); // projector on the class spreads to it
    expect(await Reservation.countDocuments({ source: 'timetable', facultyId: 'fac1', facilityName: 'R101', date: '2026-12-23' })).toBe(1);

    const views = await Weektable.find({ userId: 'fac1' }).lean();
    expect(views).toHaveLength(1);
    expect(views[0].weekStart.toISOString()).toBe('2026-12-21T00:00:00.000Z');
    expect(views[0].periods.find((p) => p.periodId === '2-3')).toMatchObject({ roomNo: 'R101', projector: 'P1', ownBookings: ['P1'] });

    const history = await BookingHistory.find().lean();
    expect(history.map((h) => h.userIdText).sort()).toEqual(['fac1', 'fac1', 'fac1', 'fac1', 'fac1', 'fac2']);
    expect(history.map((h) => h.usageDate.toISOString().slice(11))).toEqual(Array(6).fill('00:00:00.000Z'));
    expect(await Period.countDocuments()).toBe(40);
  });

  it('changes nothing when run again', async () => {
    const before = await Reservation.find().lean();
    const report = await migrate({ apply: true, log: () => {} });
    expect(report).toMatchObject({ weektablesNormalized: 0, weektablesMerged: 0, historyNormalized: 0, historyUserIdFilled: 0, bookingReservations: 0, orphanPeriods: 0 });
    expect(await Reservation.find().lean()).toEqual(before);
  });
});
