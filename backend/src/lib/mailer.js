/**
 * Outgoing email. Messages wait in a queue and are sent one at a time in the background, so a slow or
 * failing mail server never delays or breaks the action that caused them. The queue lives in memory:
 * messages still waiting when the server stops are lost.
 */
const nodemailer = require('nodemailer');
const logger = require('./logger');

const SENDER_NAME = 'Facility Booking';
const ATTEMPTS = 3;

// Domains reserved for examples and tests (RFC 2606): real mail to them only bounces back.
const RESERVED_DOMAIN = /@(?:.+\.)?(?:example\.(?:com|net|org)|(?:[^@]+\.)?(?:test|example|invalid|localhost))$/i;
const isDeliverable = (address) => Boolean(address) && !RESERVED_DOMAIN.test(address);

const gmailTransport = ({ user, pass }) => nodemailer.createTransport({
  service: 'gmail',
  auth: { user, pass },
  pool: true,
  maxConnections: 1,
  connectionTimeout: 15000,
  greetingTimeout: 15000,
});

/** Worth trying again: a dropped connection or a temporary (4xx) refusal, not a rejected login or address. */
const isTemporary = (err) => err.code !== 'EAUTH' && !(err.responseCode >= 500);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function describe(err) {
  return err.code === 'EAUTH'
    ? 'the mailbox refused the sign-in. MAIL_PASS must be a Gmail App Password, not the account password (docs/NOTIFICATIONS.md)'
    : err.message;
}

/** `transport` and `retryDelayMs` are replaced in tests. */
function createMailer(mailConfig, { transport, retryDelayMs = 5000 } = {}) {
  const configured = Boolean(mailConfig?.enabled);
  // Set once the mailbox refuses the sign-in: trying a wrong password again and again can get it locked.
  let refused = false;
  const connection = configured ? transport || gmailTransport(mailConfig) : null;
  let queue = Promise.resolve();

  async function deliver(message) {
    if (refused) return;
    for (let attempt = 1; ; attempt += 1) {
      try {
        await connection.sendMail({ from: { name: SENDER_NAME, address: mailConfig.user }, ...message });
        return;
      } catch (err) {
        refused = err.code === 'EAUTH';
        if (attempt >= ATTEMPTS || !isTemporary(err)) {
          logger.warn(`Email "${message.subject}" could not be sent: ${describe(err)}`);
          return;
        }
        await sleep(retryDelayMs * attempt);
      }
    }
  }

  return {
    /** False when mail isn't configured, or the mailbox refused the sign-in since the server started. */
    get enabled() {
      return configured && !refused;
    },
    /** Queues a message { to, subject, text, html, attachments }. Returns whether it will be sent. */
    send(message) {
      if (!this.enabled || !isDeliverable(message.to)) return false;
      queue = queue.then(() => deliver(message));
      return true;
    },
    /** Resolves when everything queued so far has been sent or given up on. */
    idle: () => queue,
    /** Signs in to the mailbox and logs the result, so a wrong password shows at startup. */
    async check() {
      if (!configured) {
        logger.info('Email is off (MAIL_USER and MAIL_PASS are not both set)');
        return false;
      }
      try {
        await connection.verify();
        logger.info('Email is on');
        return true;
      } catch (err) {
        refused = err.code === 'EAUTH';
        logger.warn(`Email will not be sent: ${describe(err)}`);
        return false;
      }
    },
  };
}

module.exports = { createMailer, isDeliverable };
