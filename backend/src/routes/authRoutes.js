const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { auth, adminOnly } = require('../middleware/auth');
const { ensureWeektablesForAllUsers } = require('../utils');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');

/** Login and (admin) registration. `loginLimiter` throttles failed login attempts. */
function createAuthRouter({ loginLimiter }) {
  const router = express.Router();

  router.post('/login', loginLimiter, validate(schemas.auth.login), async (req, res) => {
    const { userId, password } = req.body;
    const user = await User.findOne({ userId });
    if (!user) return res.status(401).json({ error: 'Invalid userId or password' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ error: 'Invalid userId or password' });

    const { secret, expiresIn } = req.app.locals.config.jwt;
    const token = jwt.sign({ userId: user.userId, role: user.role }, secret, { expiresIn });
    return res.json({ success: true, token, userId: user.userId, role: user.role });
  });

  router.post('/register', auth, adminOnly, validate(schemas.auth.register), async (req, res) => {
    const { userId, password, role, email } = req.body;
    const existing = await User.exists({ userId });
    if (existing) return res.status(409).json({ error: 'userId already registered', code: 'DUPLICATE' });

    const hashed = await bcrypt.hash(password, 10);
    await User.create({ userId, password: hashed, role, email });
    await ensureWeektablesForAllUsers();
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
        await User.create({ userId, password: await bcrypt.hash(password, 10), role, email });
        results.created.push(userId);
      } catch {
        results.failed.push({ userId, reason: 'Could not create user' });
      }
    }
    if (results.created.length > 0) await ensureWeektablesForAllUsers();
    return res.json(results);
  });

  return router;
}

module.exports = { createAuthRouter };
