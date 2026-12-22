/**
 * "Forgot password": a one-time link sent to the address on the account.
 *
 * Only a hash of the token is stored, so a copy of the database can't be used to reset anyone's password.
 * A link works once, for RESET_MINUTES; asking again, any password change and an email change cancel it.
 */
const crypto = require('crypto');
const User = require('../models/User');
const AppError = require('../lib/AppError');
const { changedNow, hashPassword } = require('../lib/passwords');

const RESET_MINUTES = 30;
/** A second request this soon sends nothing, so nobody can flood someone else's inbox. */
const RESEND_AFTER_MS = 2 * 60 * 1000;

const NO_RESET = { resetTokenHash: '', resetTokenExpiresAt: '' };
const hashOf = (token) => crypto.createHash('sha256').update(token).digest('hex');

/**
 * Creates a reset token for a user. Returns { user, token }, or null when there is no such user or a link
 * was sent moments ago; the caller must not tell the client which.
 */
async function createResetToken(userId) {
  const now = Date.now();
  const token = crypto.randomBytes(32).toString('hex');
  const recentlySent = new Date(now + RESET_MINUTES * 60 * 1000 - RESEND_AFTER_MS);
  const user = await User.findOneAndUpdate(
    { userId, resetTokenExpiresAt: { $not: { $gt: recentlySent } } },
    { resetTokenHash: hashOf(token), resetTokenExpiresAt: new Date(now + RESET_MINUTES * 60 * 1000) },
    { returnDocument: 'after' },
  ).select('userId email').lean();
  return user && { user, token };
}

/** Sets a new password with a token from a link, and signs the user out everywhere. */
async function resetWithToken(token, newPassword) {
  const valid = { resetTokenHash: hashOf(token), resetTokenExpiresAt: { $gt: new Date() } };
  const invalid = () => new AppError(400, 'This link has expired or was already used. Ask for a new one.', { code: 'RESET_LINK_INVALID' });
  if (!(await User.exists(valid))) throw invalid();
  const password = await hashPassword(newPassword);
  // The same filter again: of two simultaneous uses of one link, only the first finds it.
  const user = await User.findOneAndUpdate(valid, { $set: { password, passwordChangedAt: changedNow() }, $unset: NO_RESET }).select('userId').lean();
  if (!user) throw invalid();
  return user;
}

/** Cancels an outstanding link on a loaded user document; the caller saves it. */
function cancelReset(user) {
  user.set({ resetTokenHash: undefined, resetTokenExpiresAt: undefined });
}

module.exports = { RESET_MINUTES, RESEND_AFTER_MS, createResetToken, resetWithToken, cancelReset };
