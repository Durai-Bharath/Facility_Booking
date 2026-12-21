const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { auth, adminOnly } = require('../middleware/auth');
const { ensureWeektablesForAllUsers } = require('../utils');

const VALID_ROLES = ['student', 'student_rep', 'faculty', 'secretary', 'admin'];

/** Login and (admin) registration. `loginLimiter` throttles failed login attempts. */
function createAuthRouter({ loginLimiter }) {
  const router = express.Router();

  router.post('/login', loginLimiter, async (req, res) => {
    const { userId, password } = req.body ?? {};
    if (!userId || !password) {
      return res.status(400).json({ error: 'userId and password required' });
    }
    const user = await User.findOne({ userId });
    if (!user) return res.status(401).json({ error: 'Invalid userId or password' });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ error: 'Invalid userId or password' });

    const { secret, expiresIn } = req.app.locals.config.jwt;
    const token = jwt.sign({ userId: user.userId, role: user.role }, secret, { expiresIn });
    return res.json({ success: true, token, userId: user.userId, role: user.role });
  });

  router.post('/register', auth, adminOnly, async (req, res) => {
    const { userId, password, role, email } = req.body ?? {};
    if (!userId || !password || !role || !email) {
      return res.status(400).json({ message: 'All fields required' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Invalid role' });
    }
    const existing = await User.findOne({ userId });
    if (existing) return res.status(400).json({ message: 'userId already registered' });

    const hashed = await bcrypt.hash(password, 10);
    await User.create({ userId, password: hashed, role, email });
    await ensureWeektablesForAllUsers();
    return res.status(201).json({ message: 'User registered successfully' });
  });

  router.post('/register/bulk', auth, adminOnly, async (req, res) => {
    const { users } = req.body ?? {};
    if (!Array.isArray(users) || users.length === 0) {
      return res.status(400).json({ error: 'users array required' });
    }
    const results = { created: [], failed: [] };
    for (const u of users) {
      const { userId, password, role, email } = u ?? {};
      if (!userId || !password || !role || !email) {
        results.failed.push({ userId: userId || '?', reason: 'Missing fields' });
        continue;
      }
      if (!VALID_ROLES.includes(role)) {
        results.failed.push({ userId, reason: `Invalid role: ${role}` });
        continue;
      }
      try {
        const exists = await User.findOne({ userId });
        if (exists) {
          results.failed.push({ userId, reason: 'Already exists' });
          continue;
        }
        const hashed = await bcrypt.hash(password, 10);
        await User.create({ userId, password: hashed, role, email });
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

module.exports = { createAuthRouter, VALID_ROLES };
