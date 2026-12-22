/**
 * Starts the real backend for the E2E run: a fresh in-memory MongoDB (never a configured database),
 * NODE_ENV=test so backend/.env is not read at all, and the shifted E2E clock. Email goes to a file
 * instead of a mail server (support/mailbox.cjs): nothing is ever sent.
 */
const path = require('path')
const { ensureClockEnv, shiftClock } = require('./clock.cjs')
const { captureMail } = require('./mailbox.cjs')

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
    MAIL_USER: 'e2e@example.test',
    MAIL_PASS: 'not-used',
    ADMIN_USERID: 'e2eadmin',
    ADMIN_PASSWORD: 'E2eAdmin123',
    ADMIN_EMAIL: 'e2eadmin@example.test',
  })
  shiftClock(offsetMs)
  captureMail(require(require.resolve('nodemailer', { paths: [backendDir] })))
  const stop = async () => { await mongod.stop().catch(() => {}); process.exit(0) }
  process.once('SIGTERM', stop)
  process.once('SIGINT', stop)
  require(path.join(backendDir, 'src/server.js'))
}

main().catch((err) => { console.error(err); process.exit(1) })
