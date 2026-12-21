/**
 * Starts the real backend for the E2E run: a fresh in-memory MongoDB (never a configured database),
 * NODE_ENV=test so backend/.env is not read at all, mail disabled, and the shifted E2E clock.
 */
const path = require('path')
const { ensureClockEnv, shiftClock } = require('./clock.cjs')

const backendDir = path.resolve(__dirname, '../../backend')
const { MongoMemoryServer } = require(require.resolve('mongodb-memory-server', { paths: [backendDir] }))

async function main() {
  const { offsetMs } = ensureClockEnv()
  const mongod = await MongoMemoryServer.create()
  Object.assign(process.env, {
    NODE_ENV: 'test',
    PORT: process.env.E2E_BACKEND_PORT || '8199',
    MONGODB_URI: mongod.getUri('facility_booking_e2e'),
    JWT_SECRET: 'e2e-only-secret-not-used-anywhere-else-0123456789',
    JWT_EXPIRES_IN: '2h',
    CORS_ORIGINS: `http://localhost:${process.env.E2E_FRONTEND_PORT || '4299'}`,
    LOG_LEVEL: 'warn',
    MAIL_USER: '',
    MAIL_PASS: '',
    ADMIN_USERID: 'e2eadmin',
    ADMIN_PASSWORD: 'E2eAdmin123',
    ADMIN_EMAIL: 'e2eadmin@example.test',
  })
  shiftClock(offsetMs)
  const stop = async () => { await mongod.stop().catch(() => {}); process.exit(0) }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
  require(path.join(backendDir, 'src/server.js'))
}

main().catch((err) => { console.error(err); process.exit(1) })
