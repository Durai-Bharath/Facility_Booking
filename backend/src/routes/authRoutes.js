const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { auth, adminOnly } = require('../middleware/auth');
const schedule = require('../services/schedule');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const logger = require('../lib/logger');
const { changedNow, hashPassword, signToken } = require('../lib/passwords');

/** Login and (admin) registration. `loginLimiter` throttles failed login attempts. */
function createAuthRouter({ loginLimiter }) {
  const router = express.Router();

  router.post('/login', loginLimiter, validate(schemas.auth.login), async (req, res) => {
    const { userId, password } = req.body;
    const user = await User.findOne({ userId });
    if (!user) return res.status(401).json({ error: 'Invalid userId or password', code: 'INVALID_CREDENTIALS' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ error: 'Invalid userId or password', code: 'INVALID_CREDENTIALS' });

    const token = signToken(user, req.app.locals.config.jwt);
    return res.json({ success: true, token, userId: user.userId, role: user.role });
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
    await user.save();
    return res.json({ message: 'Password changed', token: signToken(user, req.app.locals.config.jwt) });
  });

  router.post('/register', auth, adminOnly, validate(schemas.auth.register), async (req, res) => {
    const { userId, password, role, email } = req.body;
    const existing = await User.exists({ userId });
    if (existing) return res.status(409).json({ error: `A user with ID ${userId} already exists.`, code: 'DUPLICATE' });

    const hashed = await hashPassword(password);
    await User.create({ userId, password: hashed, role, email });
    await schedule.refreshUsers([userId]);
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
      const { userId, password, role, email } = parsed.data;
      if (seen.has(userId)) {
        results.failed.push({ userId, reason: 'Duplicate in this upload' });
        continue;
      }
      seen.add(userId);
      try {
        if (await User.exists({ userId })) {
          results.failed.push({ userId, reason: 'Already exists' });
          continue;
        }
        await User.create({ userId, password: await hashPassword(password), role, email });
        results.created.push(userId);
      } catch (err) {
        // One bad row must not stop the batch; the reason goes to the log, not to the client.
        logger.error(`Bulk register: could not create ${userId}: ${err.message}`);
        results.failed.push({ userId, reason: 'Could not create user' });
      }
    }
    await schedule.refreshUsers(results.created);
    return res.json(results);
  });

  return router;
}

module.exports = { createAuthRouter };
