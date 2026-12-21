const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { auth, adminOnly, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const logger = require('../lib/logger');
const { deleteUser } = require('../services/accounts');
const { changedNow, hashPassword } = require('../lib/passwords');

// A user's profile (including email): admins, or the user themselves.
router.get('/users/:userId', auth, validate(schemas.users.byId), async (req, res) => {
  if (!isAdmin(req) && req.params.userId !== req.user.userId) {
    return res.status(403).json({ error: 'You can only view your own profile', code: 'FORBIDDEN' });
  }
  const user = await User.findOne({ userId: req.params.userId });
  if (!user) return res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });
  return res.json({ userId: user.userId, role: user.role, email: user.email });
});

router.get('/users', auth, adminOnly, async (req, res) => {
  const users = await User.find({}, 'userId role email');
  res.json(users);
});

// Delete a user (admin only, not themselves). History is kept; future bookings and requests are released (Q10).
// Admin sets a new password for another user (Q14). Their existing sessions stop working.
router.post('/users/:userId/password', auth, adminOnly, validate(schemas.users.resetPassword), async (req, res) => {
  const { userId } = req.params;
  if (userId === req.user.userId) {
    return res.status(400).json({ error: 'Use "Change password" for your own account', code: 'OWN_ACCOUNT' });
  }
  const user = await User.findOne({ userId });
  if (!user) return res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });
  user.password = await hashPassword(req.body.newPassword);
  user.passwordChangedAt = changedNow();
  await user.save();
  return res.json({ message: `New password set for ${userId}. They are signed out everywhere.` });
});

router.delete('/users/:userId', auth, adminOnly, validate(schemas.users.byId), async (req, res) => {
  const { userId } = req.params;
  if (userId === req.user.userId) return res.status(400).json({ error: 'Cannot delete your own account', code: 'BAD_REQUEST' });
  const user = await User.findOne({ userId });
  if (!user) return res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });
  await deleteUser(userId);
  return res.json({ message: `User ${userId} deleted. Their booking history is kept; future bookings and requests were released.` });
});

// POST bulk delete users (admin only)
router.post('/users/bulk-delete', auth, adminOnly, validate(schemas.users.bulkDelete), async (req, res) => {
  const { userIds } = req.body;
  const filtered = userIds.filter((id) => id !== req.user.userId);
  const results = { deleted: [], failed: [] };
  for (const userId of filtered) {
    try {
      const user = await User.findOne({ userId });
      if (!user) {
        results.failed.push({ userId, reason: 'Not found' });
        continue;
      }
      await deleteUser(userId);
      results.deleted.push(userId);
    } catch (err) {
      logger.error(`Bulk delete failed for user ${userId}`, err);
      results.failed.push({ userId, reason: 'Delete failed' });
    }
  }
  return res.json(results);
});

module.exports = router;
