const mongoose = require('mongoose');
const logger = require('../lib/logger');

/** A host label that is safe to log: never includes credentials or query options. */
function describeMongoUri(uri) {
  try {
    const { hostname, pathname } = new URL(uri);
    return `${hostname}${pathname && pathname !== '/' ? pathname : ''}`;
  } catch {
    return '(unparseable URI)';
  }
}

async function connectDatabase(uri) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  logger.info(`MongoDB connected (${describeMongoUri(uri)})`);
}

async function disconnectDatabase() {
  await mongoose.disconnect();
}

function isDatabaseConnected() {
  return mongoose.connection.readyState === 1;
}

module.exports = { connectDatabase, disconnectDatabase, isDatabaseConnected, describeMongoUri };
