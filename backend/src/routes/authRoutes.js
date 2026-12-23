const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { auth, adminOnly } = require('../middleware/auth');
const AppError = require('../lib/AppError');
const { createUser } = require('../services/accounts');
const { RESET_MINUTES, cancelReset, createResetToken, resetWithToken } = require('../services/passwordReset');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const logger = require('../lib/logger');
const { changedNow, hashPassword, signToken } = require('../lib/passwords');

/** Login, passwords and (admin) registration. The limiters throttle failed logins and reset requests. */
function createAuthRouter({ loginLimiter, resetLimiter }) {
  const router = express.Router();

  router.post('/login', loginLimiter, validate(schemas.auth.login), async (req, res) => {
    const { userId, password } = req.body;
    const user = await User.findOne({ userId });
    if (!user) return res.status(401).json({ error: 'Invalid userId or password', code: 'INVALID_CREDENTIALS' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ error: 'Invalid userId or password', code: 'INVALID_CREDENTIALS' });

    const token = signToken(user, req.app.locals.config.jwt);
    return res.json({ success: true, token, userId: user.userId, role: user.role, name: user.name || '' });
  });

  // "Forgot password": emails a one-time link. The answer is always the same and doesn't wait for the
  // lookup, so it never reveals whether the user ID exists.
  router.post('/password-reset', resetLimiter, validate(schemas.auth.requestReset), async (req, res) => {
    const { notify } = req.app.locals;
    if (!notify.enabled) {
      return res.status(503).json({ error: 'Reset links can\'t be emailed right now. Ask your administrator to set a new password.', code: 'EMAIL_OFF' });
    }
    res.json({ message: 'If this user ID exists, a reset link is on its way to its email address.' });
    try {
      const reset = await createResetToken(req.body.userId);
      if (reset) await notify.resetLink(reset.user, reset.token, RESET_MINUTES);
    } catch (err) {
      logger.error('Password reset request failed', err);
    }
    return undefined;
  });

  // The link's page: sets the new password. The token is the proof, so no sign-in is needed.
  router.post('/password-reset/confirm', validate(schemas.auth.confirmReset), async (req, res) => {
    const user = await resetWithToken(req.body.token, req.body.newPassword);
    await req.app.locals.notify.passwordChanged(user.userId);
    return res.json({ message: 'Password changed. Sign in with your new password.' });
  });

  // Any signed-in user changes their own password (Q14). Other sessions of this user stop working;
  // this one continues with the new token in the response. A wrong current password is a 400, not a
  // 401, so the client does not treat it as an expired session.
  router.post('/account/password', auth, validate(schemas.auth.changePassword), async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findOne({ userId: req.user.userId });
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({ error: 'Your current password is incorrect', code: 'WRONG_PASSWORD' });
    }
    user.password = await hashPassword(newPassword);
    user.passwordChangedAt = changedNow();
    cancelReset(user);
    await user.save();
    await req.app.locals.notify.passwordChanged(user.userId);
    return res.json({ message: 'Password changed', token: signToken(user, req.app.locals.config.jwt) });
  });

  router.post('/register', auth, adminOnly, validate(schemas.auth.register), async (req, res) => {
    await createUser(req.body);
    await req.app.locals.notify.accountCreated(req.body.userId);
    return res.status(201).json({ message: 'User registered successfully' });
  });

  router.post('/register/bulk', auth, adminOnly, validate(schemas.auth.registerBulk), async (req, res) => {
    const newUser = schemas.auth.register.body;
    const results = { created: [], failed: [] };
    const seen = new Set();
    for (const raw of req.body.users) {
      const label = typeof raw.userId === 'string' && raw.userId.trim() ? raw.userId.trim() : '?';
      const parsed = newUser.safeParse(raw);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        results.failed.push({ userId: label, reason: `${issue.path.join('.') || 'row'} ${issue.message}` });
        continue;
      }
      const { userId } = parsed.data;
      if (seen.has(userId)) {
        results.failed.push({ userId, reason: 'Duplicate in this upload' });
        continue;
      }
      seen.add(userId);
      try {
        await createUser(parsed.data);
        results.created.push(userId);
        await req.app.locals.notify.accountCreated(userId);
      } catch (err) {
        // One bad row must not stop the batch; unexpected reasons go to the log, not to the client.
        if (!(err instanceof AppError)) logger.error(`Bulk register: could not create ${userId}: ${err.message}`);
        results.failed.push({ userId, reason: err instanceof AppError ? err.message : 'Could not create user' });
      }
    }
    return res.json(results);
  });

  return router;
}

module.exports = { createAuthRouter };
