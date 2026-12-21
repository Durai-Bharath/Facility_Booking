const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Weektable = require('../models/Weektable');
const Timetable = require('../models/Timetable');
const Period = require('../models/Period');
const { auth, adminOnly, scopedUserId } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const time = require('../lib/campusTime');
const schedule = require('../services/schedule');

// Current week's periods. Non-admins always get their own; admins may pass ?userId=.
router.get('/weekperiod-details', auth, validate(schemas.timetable.weekPeriods), async (req, res) => {
  const userId = scopedUserId(req, req.query.userId);
  const user = await User.findOne({ userId });
  if (!user) return res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });

  const weekStart = time.toStoredDate(time.currentMonday());
  let weektable = await Weektable.findOne({ userId: user.userId, weekStart });
  if (!weektable) {
    await schedule.ensureWeeks(time.todayStr());
    weektable = await Weektable.findOne({ userId: user.userId, weekStart });
  }
  if (!weektable || !Array.isArray(weektable.periods)) return res.json([]);
  return res.json(weektable.periods);
});

// Replace a faculty timetable (exactly 40 periods: 5 days × 8 periods).
// Classes are re-reserved from today on and everyone in the faculty's courses gets an updated view.
// `conflicts` lists existing bookings that now clash with a class; they are not cancelled automatically.
router.post('/timetable', auth, adminOnly, validate(schemas.timetable.replace), async (req, res) => {
  const { userId, periods } = req.body;
  if (!(await User.exists({ userId }))) return res.status(404).json({ error: 'User not found', code: 'NOT_FOUND' });

  const previous = await Timetable.findOne({ userId }).lean();
  const periodDocs = await Period.insertMany(periods);
  const timetable = await Timetable.findOneAndUpdate(
    { userId },
    { userId, periods: periodDocs.map((p) => p._id) },
    { upsert: true, returnDocument: 'after' },
  );
  if (previous) await Period.deleteMany({ _id: { $in: previous.periods } });

  const conflicts = await schedule.applyTimetableChange(userId);
  return res.json({ success: true, timetable, conflicts });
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
