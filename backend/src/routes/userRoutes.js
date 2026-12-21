const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Weektable = require('../models/Weektable');
const Timetable = require('../models/Timetable');
const Period = require('../models/Period');
const BookingHistory = require('../models/BookingHistory');
const HallRequest = require('../models/HallRequest');
const AuditoriumRequest = require('../models/AuditoriumRequest');
const Enrollment = require('../models/Enrollment');
const { auth, adminOnly, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const logger = require('../lib/logger');

// Removes a user and everything that belongs to them.
// NOTE: not transactional and deletes audit history (audit H8, Q10) — to be revisited in Phase 3.
async function deleteUserCascade(userId) {
  const user = await User.findOne({ userId });
  if (!user) return;
  const timetable = await Timetable.findOne({ userId });
  if (timetable) {
    await Period.deleteMany({ _id: { $in: timetable.periods } });
    await Timetable.deleteOne({ userId });
  }
  await Weektable.deleteMany({ userId });
  // Remove the faculty's enrollment, and this user from every course's student/rep lists
  await Enrollment.deleteOne({ facultyId: userId });
  await Enrollment.updateMany(
    {},
    { $pull: { 'courses.$[].students': userId, 'courses.$[].studentReps': userId } },
  );
  await BookingHistory.deleteMany({ userId: user._id });
  await HallRequest.deleteMany({ userId });
  await AuditoriumRequest.deleteMany({ userId });
  await User.deleteOne({ userId });
}

// A user's profile (including email): admins, or the user themselves.
router.get('/users/:userId', auth, validate(schemas.users.byId), async (req, res) => {
  if (!isAdmin(req) && req.params.userId !== req.user.userId) {
    return res.status(403).json({ error: 'You can only view your own profile', code: 'FORBIDDEN' });
  }
  const user = await User.findOne({ userId: req.params.userId });
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json({ userId: user.userId, role: user.role, email: user.email });
});

router.get('/users', auth, adminOnly, async (req, res) => {
  const users = await User.find({}, 'userId role email');
  res.json(users);
});

// DELETE single user + all their data (admin only, cannot delete self)
router.delete('/users/:userId', auth, adminOnly, validate(schemas.users.byId), async (req, res) => {
  const { userId } = req.params;
  if (userId === req.user.userId) return res.status(400).json({ error: 'Cannot delete your own account' });
  const user = await User.findOne({ userId });
  if (!user) return res.status(404).json({ error: 'User not found' });
  await deleteUserCascade(userId);
  return res.json({ message: `User ${userId} and all associated data deleted` });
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
      await deleteUserCascade(userId);
      results.deleted.push(userId);
    } catch (err) {
      logger.error(`Bulk delete failed for user ${userId}`, err);
      results.failed.push({ userId, reason: 'Delete failed' });
    }
  }
  return res.json(results);
});

module.exports = router;
