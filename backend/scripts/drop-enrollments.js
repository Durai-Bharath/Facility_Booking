/**
 * DESTRUCTIVE maintenance script: drops the `enrollments` collection so enrollments can be rebuilt from the admin UI.
 *
 * Usage (from backend/):
 *   node scripts/drop-enrollments.js            # dry run: shows the target database and document count
 *   node scripts/drop-enrollments.js --confirm  # actually drops the collection
 *
 * Uses the same database selection as the server (NODE_ENV + MONGODB_URI / MONGODB_DEV_URI / MONGODB_PROD_URI).
 * Refuses to run against production unless --allow-production is also passed. Take a backup (mongodump) first.
 */
const mongoose = require('mongoose');
const { loadConfig } = require('../src/config');
const { describeMongoUri } = require('../src/db');

async function main() {
  const args = new Set(process.argv.slice(2));
  const config = loadConfig();
  const target = describeMongoUri(config.mongoUri);

  if (config.isProduction && !args.has('--allow-production')) {
    console.error(`Refusing to modify the PRODUCTION database (${target}) without --allow-production.`);
    process.exit(1);
  }

  await mongoose.connect(config.mongoUri);
  const collection = mongoose.connection.collection('enrollments');
  const count = await collection.countDocuments().catch(() => 0);
  console.log(`Target: ${target} (${config.env}). enrollments documents: ${count}`);

  if (!args.has('--confirm')) {
    console.log('Dry run only. Re-run with --confirm to drop the collection.');
  } else {
    await collection.drop().catch(() => console.log('Collection did not exist.'));
    console.log('enrollments collection dropped. Rebuild enrollments from the admin UI.');
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
