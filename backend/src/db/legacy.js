const mongoose = require('mongoose');
const logger = require('../lib/logger');

/** Collections that only versions before class timetables used (docs/MIGRATION.md). */
const LEGACY_COLLECTIONS = ['auditoriumrequests', 'enrollments', 'periods', 'timetables', 'weektables'];
const LEGACY_ROLES = ['secretary', 'student'];

async function legacyCollections(db = mongoose.connection.db) {
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  return LEGACY_COLLECTIONS.filter((name) => names.includes(name));
}

/** Old data makes accounts and rooms misbehave in confusing ways, so say plainly what is missing. */
async function warnIfNotMigrated() {
  const { db } = mongoose.connection;
  const oldUsers = await db.collection('users').countDocuments({ role: { $in: LEGACY_ROLES } });
  if (oldUsers || (await legacyCollections(db)).length) {
    logger.warn('This database still has data from before class timetables. Run "node scripts/migrate-class-timetables.js" (docs/MIGRATION.md).');
  }
  if ((await db.listCollections({ name: 'hallrequests' }, { nameOnly: true }).toArray()).length) {
    logger.warn('Earlier hall bookings and requests are not shown yet. Run "node scripts/migrate-event-bookings.js" (docs/MIGRATION.md).');
  }
}

module.exports = { LEGACY_COLLECTIONS, LEGACY_ROLES, legacyCollections, warnIfNotMigrated };
