const bcrypt = require('bcryptjs');
const User = require('../models/User');
const logger = require('../lib/logger');

/**
 * Create the first admin account when no admin exists yet, from ADMIN_USERID / ADMIN_PASSWORD / ADMIN_EMAIL.
 * There is no built-in default password, and the password is never logged.
 * @returns {Promise<'exists'|'created'|'skipped'>}
 */
async function seedInitialAdmin(initialAdmin) {
  const adminExists = await User.exists({ role: 'admin' });
  if (adminExists) return 'exists';

  if (!initialAdmin) {
    logger.warn('No admin account exists and ADMIN_USERID/ADMIN_PASSWORD/ADMIN_EMAIL are not set; no admin was created.');
    return 'skipped';
  }

  const password = await bcrypt.hash(initialAdmin.password, 10);
  await User.create({ userId: initialAdmin.userId, password, role: 'admin', email: initialAdmin.email, name: initialAdmin.name });
  logger.info(`Initial admin account "${initialAdmin.userId}" created.`);
  return 'created';
}

module.exports = { seedInitialAdmin };
