const User = require('../models/User');
const logger = require('./logger');
const { sendMail } = require('./mailer');

/**
 * Emails the users matching `filter` that an admin freed their room, lab or projector. Sending happens in the
 * background. Resolves to whether anyone is being emailed.
 */
async function notifyFreed(req, filter, { facilityName, date, periodNo }) {
  const mailConfig = req.app.locals.config.mail;
  if (!mailConfig.enabled) return false;
  const users = await User.find({ ...filter, email: { $ne: '' } }).select('email').lean();
  for (const user of users) {
    sendMail(mailConfig, {
      to: user.email,
      subject: 'Slot Freed by Admin',
      text: `Booking cancelled:\nFacility: ${facilityName}\nDate: ${date}\nPeriod: ${periodNo}\n\nThe booking has been freed by the admin.`,
    }).catch((err) => logger.warn(`Slot-freed email failed: ${err.message}`));
  }
  return users.length > 0;
}

module.exports = { notifyFreed };
