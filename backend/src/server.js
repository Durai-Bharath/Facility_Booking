const { loadConfig, ConfigError } = require('./config');
const logger = require('./lib/logger');
const { connectDatabase, disconnectDatabase } = require('./db');
const { seedInitialAdmin } = require('./db/seed');
const { warnIfNotMigrated } = require('./db/legacy');
const { createApp } = require('./app');

async function start() {
  const config = loadConfig();
  logger.setLevel(config.logLevel);
  logger.info(`Starting in ${config.env} mode`);

  await connectDatabase(config.mongoUri);
  await warnIfNotMigrated();
  await seedInitialAdmin(config.initialAdmin);

  const app = createApp(config);
  const server = app.listen(config.port, config.host, () => logger.info(`Server running on ${config.host ? `${config.host}:` : 'port '}${config.port}`));
  app.locals.notify.check(); // logs its own result; nothing waits for it

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDatabase().catch((err) => logger.error('Error closing database connection', err));
      process.exit(0);
    });
    // Force exit if open connections keep the server alive.
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch((err) => {
  if (err instanceof ConfigError) {
    console.error(err.message);
  } else {
    logger.error('Failed to start server', err);
  }
  process.exit(1);
});
