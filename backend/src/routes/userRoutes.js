const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { auth, adminOnly, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const logger = require('../lib/logger');
const AppError = require('../lib/AppError');
const { deleteUser, updateUser } = require('../services/accounts');
const { cancelReset } = require('../services/passwordReset');
const { classLabeller } = require('../services/classes');
const { changedNow, hashPassword } = require('../lib/passwords');

const PROFILE_FIELDS = 'userId role email name programId year batch classKey';

/** Users as the API returns them: never the password, plus a readable class for student reps. */
async function toProfiles(users) {
  const labelFor = await classLabeller();
  return users.map((u) => ({
    _id: u._id,
    userId: u.userId,
    role: u.role,
    email: u.email,
    name: u.name || '',
    ...(u.classKey && { programId: u.programId, year: u.year, batch: u.batch, classKey: u.classKey, classLabel: labelFor(u.classKey) }),
  }));
}

// A user's profile (including email and class): admins, or the user themselves.
router.get('/users/:userId', auth, validate(schemas.users.byId), async (req, res) => {
  if (!isAdmin(req) && req.params.userId !== req.user.userId) {
    return res.status(403).json({ error: 'You can only view your own profile', code: 'FORBIDDEN' });
  }
  const user = await User.findOne({ userId: req.params.userId }).select(PROFILE_FIELDS).lean();
  if (!user) return res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });
  return res.json((await toProfiles([user]))[0]);
});

router.get('/users', auth, adminOnly, async (req, res) => {
  res.json(await toProfiles(await User.find({}).select(PROFILE_FIELDS).lean()));
});

// Change a user's name, email or (student reps) class. The user ID and role are fixed.
router.put('/users/:userId', auth, adminOnly, validate(schemas.users.update), async (req, res) => {
  const user = await updateUser(req.params.userId, req.body);
  res.json((await toProfiles([user]))[0]);
});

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
  cancelReset(user);
  await user.save();
  await req.app.locals.notify.passwordReset(userId);
  return res.json({ message: `New password set for ${userId}. They are signed out everywhere.` });
});

// Delete a user (admin only, not themselves). History is kept; future bookings and requests are released (Q10).
router.delete('/users/:userId', auth, adminOnly, validate(schemas.users.byId), async (req, res) => {
  const { userId } = req.params;
  if (userId === req.user.userId) return res.status(400).json({ error: 'Cannot delete your own account', code: 'BAD_REQUEST' });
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
      await deleteUser(userId);
      results.deleted.push(userId);
    } catch (err) {
      if (!(err instanceof AppError)) logger.error(`Bulk delete failed for user ${userId}`, err);
      results.failed.push({ userId, reason: err instanceof AppError ? err.message : 'Delete failed' });
    }
  }
  return res.json(results);
});

module.exports = router;
