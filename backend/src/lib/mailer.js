const nodemailer = require('nodemailer');
const logger = require('./logger');

let cachedTransport = null;
let cachedUser = null;

function getTransport(mailConfig) {
  if (!cachedTransport || cachedUser !== mailConfig.user) {
    cachedTransport = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: mailConfig.user, pass: mailConfig.pass },
    });
    cachedUser = mailConfig.user;
  }
  return cachedTransport;
}

/**
 * Send an email. Never throws: email is a side effect of the business operation,
 * so a delivery failure is logged instead of failing the request.
 * @returns {Promise<boolean>} whether the message was handed to the mail server
 */
async function sendMail(mailConfig, { to, subject, text, attachments }) {
  if (!mailConfig?.enabled) {
    logger.debug(`Mail disabled; not sending "${subject}"`);
    return false;
  }
  try {
    await getTransport(mailConfig).sendMail({ from: mailConfig.user, to, subject, text, attachments });
    return true;
  } catch (err) {
    logger.warn(`Email "${subject}" could not be sent: ${err.message}`);
    return false;
  }
}

module.exports = { sendMail };
