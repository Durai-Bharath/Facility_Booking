const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Weektable = require('../models/Weektable');
const Timetable = require('../models/Timetable');
const Period = require('../models/Period');
const Enrollment = require('../models/Enrollment');
const { auth, adminOnly, scopedUserId } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { getCurrentWeekStart, regenerateWeektablesForUser } = require('../utils');

// Current week's periods. Non-admins always get their own; admins may pass ?userId=.
router.get('/weekperiod-details', auth, validate(schemas.timetable.weekPeriods), async (req, res) => {
  const userId = scopedUserId(req, req.query.userId);
  const user = await User.findOne({ userId });
  if (!user) return res.status(404).json({ error: 'User not found' });

  const weektable = await Weektable.findOne({ userId: user.userId, weekStart: getCurrentWeekStart() });
  if (!weektable || !Array.isArray(weektable.periods)) return res.json([]);
  return res.json(weektable.periods);
});

// Replace a faculty timetable (exactly 40 periods: 5 days × 8 periods)
router.post('/timetable', auth, adminOnly, validate(schemas.timetable.replace), async (req, res) => {
  const { userId, periods } = req.body;
  if (!(await User.exists({ userId }))) return res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });
  // NOTE: not atomic and leaves the old Period docs orphaned (audit H8) — Phase 3.
  await Timetable.deleteOne({ userId });
  const periodDocs = await Period.insertMany(periods);
  const timetable = await Timetable.create({ userId, periods: periodDocs.map((p) => p._id) });
  await regenerateWeektablesForUser(userId);

  // Also regenerate for all students/reps enrolled under this faculty
  const enrollment = await Enrollment.findOne({ facultyId: userId });
  if (enrollment) {
    const memberIds = new Set();
    for (const course of enrollment.courses) {
      course.studentReps.forEach((id) => memberIds.add(id));
      course.students.forEach((id) => memberIds.add(id));
    }
    for (const memberId of memberIds) {
      await regenerateWeektablesForUser(memberId);
    }
  }

  return res.json({ success: true, timetable });
});

router.get('/timetable', auth, adminOnly, validate(schemas.timetable.get), async (req, res) => {
  const { userId } = req.query;
  const timetable = await Timetable.findOne({ userId }).populate('periods');
  if (!timetable) return res.json({ periods: [] });

  const periods = timetable.periods
    .map((p) => ({
      periodNo: p.periodNo,
      day: p.day,
      periodId: p.periodId,
      free: p.free !== false,
      roomNo: p.roomNo || '',
      courseCode: p.courseCode || '',
      staffName: p.staffName || '',
      lab: p.lab || '',
      projector: p.projector || '',
      startTime: p.startTime || '',
      endTime: p.endTime || '',
    }))
    .sort((a, b) => (a.day !== b.day ? a.day - b.day : a.periodNo - b.periodNo));

  return res.json({ periods });
});

module.exports = router;
