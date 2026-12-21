/**
 * Phase 5 data migration: auditoriums become managed facilities (docs/DECISIONS.md Q13).
 * Creates the two venues the request page used to hard-code, with the same details, so existing
 * auditorium requests keep matching a facility. Also reports requests whose venue matches no
 * auditorium facility (they are kept as they are).
 *
 * Usage (from backend/):
 *   node scripts/migrate-phase5.js                       # dry run: reports, writes nothing
 *   node scripts/migrate-phase5.js --confirm             # applies
 *   ... --confirm --allow-production                     # required in addition for the production database
 *
 * Safe to run more than once: existing facilities with these names are left unchanged.
 */
const mongoose = require('mongoose');

const DEFAULT_AUDITORIUMS = [
  { name: 'Vivekananda Auditorium', location: 'Block A', capacity: 500, features: ['AC', 'Projector', 'Sound System'] },
  { name: 'Tag Auditorium', location: 'Block B', capacity: 300, features: ['Projector', 'Sound System'] },
];

async function migrate({ apply = false } = {}) {
  const Facility = require('../src/models/Facility');
  const AuditoriumRequest = require('../src/models/AuditoriumRequest');
  const report = { apply, created: [], alreadyPresent: [], nameTakenByOtherType: [], requestsWithUnknownVenue: [] };

  for (const audi of DEFAULT_AUDITORIUMS) {
    const existing = await Facility.findOne({ name: audi.name }).lean();
    if (existing && existing.type !== 'auditorium') report.nameTakenByOtherType.push(`${audi.name} (${existing.type})`);
    else if (existing) report.alreadyPresent.push(audi.name);
    else {
      report.created.push(audi.name);
      if (apply) await Facility.create({ ...audi, type: 'auditorium', bookable: true });
    }
  }

  const known = new Set(
    (await Facility.find({ type: 'auditorium' }).select('name').lean()).map((f) => f.name)
      .concat(apply ? [] : report.created),
  );
  const venues = await AuditoriumRequest.distinct('venue');
  report.requestsWithUnknownVenue = venues.filter((v) => !known.has(v));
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
  await mongoose.connect(config.mongoUri);
  console.log(`Target: ${target} (${config.env})`);
  const report = await migrate({ apply: args.has('--confirm') });
  console.log(JSON.stringify(report, null, 2));
  if (!args.has('--confirm')) console.log('Re-run with --confirm to apply (take a backup first).');
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { migrate, DEFAULT_AUDITORIUMS };
