/**
 * Moves a database from hall requests to event bookings for every facility (docs/MIGRATION.md).
 * Run it after migrate-class-timetables.js, with the backend stopped.
 *
 * Usage (from backend/):
 *   node scripts/migrate-event-bookings.js                       # dry run: reports, writes nothing
 *   node scripts/migrate-event-bookings.js --confirm             # applies
 *   ... --confirm --allow-production                             # also needed for the production database
 *
 * Nothing is lost, but take a backup first (mongodump). Safe to run more than once.
 *   1. Every hall request becomes an event booking in "facilityrequests" (hallName is now facilityName).
 *      The old "hallrequests" collection is dropped once all of them are copied.
 *   2. The stored "room was already booked" marks of classes are deleted: they are now worked out when needed.
 */
const mongoose = require('mongoose');

async function migrate({ apply = false } = {}) {
  const { db } = mongoose.connection;
  const FacilityRequest = require('../src/models/FacilityRequest');
  const TimetableEntry = require('../src/models/TimetableEntry');
  const exists = (await db.listCollections({ name: 'hallrequests' }).toArray()).length > 0;
  const old = db.collection('hallrequests');
  const requests = db.collection('facilityrequests');
  const bookedMarks = { reason: 'booked' };
  const report = {
    apply,
    hallRequestsMoved: exists ? await old.countDocuments() : 0,
    bookedMarksDeleted: await db.collection('classcancellations').countDocuments(bookedMarks),
  };
  if (!apply) return report;

  if (exists) {
    const types = new Map((await db.collection('facilities').find({}).toArray()).map((f) => [f.name, f.type]));
    for await (const { _id, hallName, ...rest } of old.find({})) {
      const moved = { ...rest, purpose: 'event', weekly: false, facilityName: hallName, facilityType: types.get(hallName) || 'hall' };
      await requests.replaceOne({ _id }, moved, { upsert: true });
    }
    const ids = await old.distinct('_id');
    const copied = await requests.countDocuments({ _id: { $in: ids } });
    if (copied !== ids.length) throw new Error(`Only ${copied} of ${ids.length} hall requests were copied; hallrequests was kept`);
    await old.drop();
  }
  await db.collection('classcancellations').deleteMany(bookedMarks);
  await FacilityRequest.createIndexes();
  await TimetableEntry.createIndexes();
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

module.exports = { migrate };
