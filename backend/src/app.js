const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const { createLoginLimiter, createResetLimiter } = require('./middleware/rateLimit');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { isDatabaseConnected } = require('./db');
const { createNotifier } = require('./notifications');

const { createAuthRouter } = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const timetableRoutes = require('./routes/timetableRoutes');
const bookingHistoryRoutes = require('./routes/bookingHistoryRoutes');
const academicRoutes = require('./routes/academicRoutes');
const bookRoutes = require('./routes/bookRoutes');
const facilityRoutes = require('./routes/facilityRoutes');
const requestRoutes = require('./routes/requestRoutes');
const adminRoutes = require('./routes/adminRoutes');

function corsOptions(allowedOrigins) {
  return {
    origin(origin, callback) {
      // Requests without an Origin header (curl, server-to-server, health checks) are not CORS requests.
      callback(null, !origin || allowedOrigins.includes(origin));
    },
    // Paged lists report their total here; the browser hides it from a cross-origin frontend unless exposed.
    exposedHeaders: ['X-Total-Count'],
  };
}

/** Every API router and the path it is mounted at, under /api. */
function apiRouters(config) {
  return [
    ['', createAuthRouter({ loginLimiter: createLoginLimiter(config.loginRateLimit), resetLimiter: createResetLimiter() })],
    ['', userRoutes],
    ['', timetableRoutes],
    ['', bookingHistoryRoutes],
    ['', academicRoutes],
    ['', bookRoutes],
    ['', facilityRoutes],
    ['', requestRoutes],
    ['/admin', adminRoutes],
  ];
}

/**
 * Build the Express application. Does not connect to the database or listen on a port,
 * so tests can drive it directly with Supertest.
 */
function createApp(config) {
  const app = express();
  app.locals.config = config;
  app.locals.notify = createNotifier(config);

  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);

  app.use(helmet());
  app.use(cors(corsOptions(config.corsOrigins)));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (req, res) => {
    const database = isDatabaseConnected() ? 'connected' : 'disconnected';
    res.status(database === 'connected' ? 200 : 503).json({ status: database === 'connected' ? 'ok' : 'degraded', database });
  });

  // The table is also read by the tests that keep
  // docs/API.md and the permission matrix complete (tests/integration/routeInventory.test.js).
  const api = express.Router();
  for (const [prefix, router] of apiRouters(config)) {
    if (prefix) api.use(prefix, router);
    else api.use(router);
  }
  app.use('/api', api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp, apiRouters };
