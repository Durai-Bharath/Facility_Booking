/**
 * Moves a database from the faculty-timetable version to class timetables (docs/MIGRATION.md).
 *
 * Usage (from backend/):
 *   node scripts/migrate-class-timetables.js                       # dry run: reports, writes nothing
 *   node scripts/migrate-class-timetables.js --confirm             # applies
 *   ... --confirm --allow-production                               # also needed for the production database
 *
 * DELETES DATA: take a backup first (mongodump). Safe to run more than once.
 *   1. Faculty get their display name from the old enrollment data.
 *   2. Role "secretary" becomes "csea"; plain "student" accounts are deleted (their history is kept).
 *   3. Course enrollment, faculty timetables, week views and auditorium requests are dropped.
 *   4. Auditorium facilities are deleted.
 *   5. Reservations keep only real bookings, without the old course and timetable fields.
 *   6. The programs ME CSE, ME CSE (DSCS) and BE CSE (batches P, Q, N) are added if there are none.
 * The report ends with what the admin has to fill in afterwards.
 */
const mongoose = require('mongoose');
const { LEGACY_COLLECTIONS, legacyCollections } = require('../src/db/legacy');

const DEFAULT_PROGRAMS = [
  { name: 'BE CSE', years: 4, batches: ['P', 'Q', 'N'] },
  { name: 'ME CSE', years: 2, batches: [] },
  { name: 'ME CSE (DSCS)', years: 2, batches: [] },
];
const OLD_RESERVATION_FIELDS = { source: '', facultyId: '', courseCode: '', staffName: '', cancelledAt: '' };
const OLD_RESERVATION_INDEXES = ['one_booking_per_slot', 'one_row_per_class', 'facultyId_1_date_1'];

async function migrate({ apply = false } = {}) {
  const Program = require('../src/models/Program');
  const Reservation = require('../src/models/Reservation');
  const { db } = mongoose.connection;
  const users = db.collection('users');
  const facilities = db.collection('facilities');
  const reservations = db.collection('reservations');
  const legacy = await legacyCollections(db);
  const report = { apply };

  const enrollments = legacy.includes('enrollments') ? await db.collection('enrollments').find({}).toArray() : [];
  report.facultyNamed = 0;
  for (const { facultyId, staffName } of enrollments) {
    const unnamed = { userId: facultyId, role: 'faculty', name: { $in: [null, ''] } };
    if (!staffName || !(await users.countDocuments(unnamed))) continue;
    report.facultyNamed += 1;
    if (apply) await users.updateOne(unnamed, { $set: { name: staffName } });
  }

  report.secretariesToCsea = await users.countDocuments({ role: 'secretary' });
  report.studentsDeleted = await users.countDocuments({ role: 'student' });
  report.auditoriumsDeleted = (await facilities.find({ type: 'auditorium' }).toArray()).map((f) => f.name);
  report.collectionsDropped = {};
  for (const name of LEGACY_COLLECTIONS.filter((n) => legacy.includes(n))) {
    report.collectionsDropped[name] = await db.collection(name).countDocuments();
  }
  report.timetableReservationsDeleted = await reservations.countDocuments({ source: 'timetable' });
  report.bookingsKept = await reservations.countDocuments({ source: { $ne: 'timetable' } });
  report.programsAdded = (await Program.countDocuments()) ? [] : DEFAULT_PROGRAMS.map((p) => p.name);

  if (apply) {
    await users.updateMany({ role: 'secretary' }, { $set: { role: 'csea' } });
    await users.deleteMany({ role: 'student' });
    await facilities.deleteMany({ type: 'auditorium' });
    await reservations.deleteMany({ source: 'timetable' });
    await reservations.updateMany({}, { $unset: OLD_RESERVATION_FIELDS });
    const indexes = await reservations.indexes().catch(() => []); // no collection yet
    for (const { name } of indexes) if (OLD_RESERVATION_INDEXES.includes(name)) await reservations.dropIndex(name);
    await Reservation.createIndexes();
    if (report.programsAdded.length) await Program.insertMany(DEFAULT_PROGRAMS);
    for (const name of Object.keys(report.collectionsDropped)) await db.collection(name).drop();
  }

  report.toDoForAdmin = {
    studentRepsWithoutClass: await users.distinct('userId', { role: 'student_rep', classKey: { $in: [null, ''] } }),
    facultyWithoutName: (await users.distinct('userId', { role: 'faculty', name: { $in: [null, ''] } }))
      .filter((id) => apply || !enrollments.some((e) => e.facultyId === id && e.staffName)),
    placesWithoutCapacity: await facilities.distinct('name', { type: { $in: ['room', 'lab', 'hall'] }, capacity: null }),
  };
  return report;
}

async function main() {
  const { loadConfig } = require('../src/config');
  const { describeMongoUri } = require('../src/db');
  const args = new Set(process.argv.slice(2));
  const config = loadConfig();
  const target = describeMongoUri(config.mongoUri);

  if (config.isProduction && !args.has('--allow-production')) {
    console.error(`Refusing to modify the PRODUCTION database (${target}) without --allow-production.`);
    process.exit(1);
  }
  await mongoose.connect(config.mongoUri, { autoIndex: false });
  console.log(`Target: ${target} (${config.env})`);
  const report = await migrate({ apply: args.has('--confirm') });
  console.log(JSON.stringify(report, null, 2));
  if (!args.has('--confirm')) console.log('Dry run only. Re-run with --confirm to apply (take a backup first).');
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { migrate, DEFAULT_PROGRAMS };
