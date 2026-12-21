const { loadConfig, ConfigError } = require('./config');
const logger = require('./lib/logger');
const { connectDatabase, disconnectDatabase } = require('./db');
const { seedInitialAdmin } = require('./db/seed');
const schedule = require('./services/schedule');
const { DEFAULT_WINDOW_DAYS } = require('./services/booking');
const time = require('./lib/campusTime');
const { createApp } = require('./app');

async function start() {
  const config = loadConfig();
  logger.setLevel(config.logLevel);
  logger.info(`Starting in ${config.env} mode`);

  await connectDatabase(config.mongoUri);
  await seedInitialAdmin(config.initialAdmin);

  const app = createApp(config);
  const server = app.listen(config.port, () => logger.info(`Server running on port ${config.port}`));

  // Generate week views and class reservations for the whole booking window in the background.
  // Requests that need a week first generate it themselves, so nothing waits on this.
  schedule
    .ensureWeeks(time.addDays(time.todayStr(), DEFAULT_WINDOW_DAYS))
    .then(({ created }) => logger.info(`Week views ready (${created} created)`))
    .catch((err) => logger.error('Generating week views failed', err));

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
