/** scripts/migrate-class-timetables.js on data shaped like the previous version. */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDatabase, clearDatabase, cjsRequire } from '../helpers/testApp.js';

const mongoose = cjsRequire('mongoose');
const { migrate } = cjsRequire('../../scripts/migrate-class-timetables.js');

let stopDatabase;
const col = (name) => mongoose.connection.collection(name);

beforeAll(async () => { stopDatabase = await startTestDatabase(); });
afterAll(async () => { await stopDatabase?.(); });
beforeEach(async () => {
  await clearDatabase();
  await col('users').insertMany([
    { userId: 'admin', role: 'admin' }, { userId: 'fac1', role: 'faculty' }, { userId: 'sec1', role: 'secretary' },
    { userId: 'rep1', role: 'student_rep' }, { userId: 'stu1', role: 'student' }, { userId: 'stu2', role: 'student' },
  ]);
  await col('enrollments').insertOne({ facultyId: 'fac1', staffName: 'Dr. Meena Rao', courses: [] });
  for (const name of ['timetables', 'periods', 'weektables', 'auditoriumrequests']) await col(name).insertOne({ old: true });
  await col('facilities').insertMany([{ name: 'KP101', type: 'room' }, { name: 'Tag', type: 'auditorium' }]);
  await col('reservations').insertMany([
    { facilityName: 'KP101', type: 'room', date: '2026-12-23', periodNo: 4, source: 'booking', bookedBy: 'sec1', courseCode: 'CS1', facultyId: 'fac1' },
    { facilityName: 'KP101', type: 'room', date: '2026-12-24', periodNo: 4, source: 'timetable', facultyId: 'fac1', cancelledAt: null },
  ]);
});

const roles = async () => (await col('users').find().sort({ userId: 1 }).toArray()).map((u) => `${u.userId}:${u.role}`);

describe('class timetable migration', () => {
  it('a dry run reports without changing anything', async () => {
    const report = await migrate();
    expect(report).toMatchObject({ secretariesToCsea: 1, studentsDeleted: 2, auditoriumsDeleted: ['Tag'], bookingsKept: 1, timetableReservationsDeleted: 1, facultyNamed: 1 });
    expect(await col('users').countDocuments()).toBe(6);
    expect(await col('enrollments').countDocuments()).toBe(1);
    expect(await col('programs').countDocuments()).toBe(0);
  });

  it('applies everything, keeps bookings, and a second run finds nothing left', async () => {
    const report = await migrate({ apply: true });
    expect(report.toDoForAdmin).toEqual({ studentRepsWithoutClass: ['rep1'], facultyWithoutName: [], placesWithoutCapacity: ['KP101'] });
    expect(await roles()).toEqual(['admin:admin', 'fac1:faculty', 'rep1:student_rep', 'sec1:csea']);
    expect((await col('users').findOne({ userId: 'fac1' })).name).toBe('Dr. Meena Rao');
    const names = (await mongoose.connection.db.listCollections().toArray()).map((c) => c.name);
    expect(names.filter((n) => /enroll|auditorium|weektable|periods|timetables$/.test(n))).toEqual([]);
    const [kept, ...rest] = await col('reservations').find().toArray();
    expect(rest).toEqual([]);
    expect(Object.keys(kept).sort()).toEqual(['_id', 'bookedBy', 'date', 'facilityName', 'periodNo', 'type']);
    expect(await col('programs').countDocuments()).toBe(3);

    const again = await migrate({ apply: true });
    expect(again).toMatchObject({ secretariesToCsea: 0, studentsDeleted: 0, collectionsDropped: {}, timetableReservationsDeleted: 0, programsAdded: [] });
  });
});
