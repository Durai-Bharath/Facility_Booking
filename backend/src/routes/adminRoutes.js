const express = require('express');
const router = express.Router();
const User = require('../models/User');
const HallRequest = require('../models/HallRequest');
const Reservation = require('../models/Reservation');
const Semester = require('../models/Semester');
const SpecialWorkingDay = require('../models/SpecialWorkingDay');
const HolidayDay = require('../models/HolidayDay');
const { auth, adminOnly, requirePermission } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { sendMail } = require('../lib/mailer');
const logger = require('../lib/logger');
const time = require('../lib/campusTime');
const schedule = require('../services/schedule');
const booking = require('../services/booking');

// ─── Available dates ─────────────────────────────────────────────────────────

// Working dates from today to the end of the booking window, or of the last semester if later: weekdays
// and special Saturdays, minus holidays.
router.get('/available-week-dates', auth, async (req, res) => {
  const today = time.todayStr();
  const windowEnd = time.addDays(today, booking.DEFAULT_WINDOW_DAYS);
  const last = await Semester.findOne({}).sort({ endDate: -1 }).lean();
  const until = last && last.endDate > windowEnd ? last.endDate : windowEnd;
  res.json((await schedule.workingDates(today, until)).map((d) => d.date));
});

// ─── Holidays / Off Days ──────────────────────────────────────────────────────

router.get('/holidays', auth, async (req, res) => {
  res.json(await HolidayDay.find({}).sort({ date: 1 }));
});

// Add single or bulk holidays: { dates: ['YYYY-MM-DD',...], label }
router.post('/holidays', auth, adminOnly, validate(schemas.admin.addHolidays), async (req, res) => {
  const { dates, label } = req.body;
  await HolidayDay.bulkWrite(
    dates.map((date) => ({
      updateOne: { filter: { date }, update: { $set: { date, label: label || '' } }, upsert: true },
    })),
  );
  res.json({ added: dates, skipped: [] });
});

router.delete('/holidays/:date', auth, adminOnly, validate(schemas.admin.dateParam), async (req, res) => {
  await HolidayDay.deleteOne({ date: req.params.date });
  await schedule.yieldToBookings();
  res.json({ message: 'Holiday removed' });
});

// ─── Usage status ─────────────────────────────────────────────────────────────

// Who is using which facility on a date (shared availability for everyone who can book).
// `canFree` tells whether the signed-in user may free that class or booking.
router.get(
  '/usage-status',
  auth,
  requirePermission('viewAvailability'),
  validate(schemas.admin.usageStatus),
  async (req, res) => {
    res.json(await booking.usageOn(req.user, req.query.date));
  },
);

// ─── Special Working Days (Saturday) ─────────────────────────────────────────

router.get('/special-days', auth, async (req, res) => {
  res.json(await SpecialWorkingDay.find({}).sort({ date: 1 }));
});

// A special Saturday that follows a weekday runs that weekday's timetable (Q8).
router.post('/special-days', auth, adminOnly, validate(schemas.admin.addSpecialDay), async (req, res) => {
  const { date, followsDay, label } = req.body;
  if (time.dayOfWeek(date) !== 6) {
    return res.status(400).json({ error: 'Only Saturdays can be special working days', code: 'BAD_REQUEST' });
  }
  const doc = await SpecialWorkingDay.findOneAndUpdate(
    { date },
    { date, followsDay: followsDay ?? null, label: label || '' },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  await schedule.yieldToBookings();
  return res.json(doc);
});

// Its classes no longer take place. Bookings already made for it are kept and counted.
router.delete('/special-days/:date', auth, adminOnly, validate(schemas.admin.dateParam), async (req, res) => {
  const { date } = req.params;
  await SpecialWorkingDay.deleteOne({ date });
  const bookingsKept = await Reservation.countDocuments({ date });
  res.json({ message: 'Special day removed', bookingsKept });
});

// ─── Admin frees a hall slot and notifies the user ───────────────────────────

router.post('/free-slot-hall', auth, adminOnly, validate(schemas.admin.freeSlotHall), async (req, res) => {
  const { hallName, date, startTime, endTime, userId } = req.body;
  const hallReq = await HallRequest.findOneAndUpdate(
    { userId, hallName, date, startTime: { $lte: startTime }, endTime: { $gte: endTime }, status: 'accepted' },
    { $set: { status: 'withdrawn' } },
    { returnDocument: 'after' },
  );
  if (!hallReq) return res.status(404).json({ error: 'No matching accepted hall booking found', code: 'NOT_FOUND' });
  const user = await User.findOne({ userId }).lean();
  const emailed = Boolean(req.app.locals.config.mail.enabled && user?.email);
  if (emailed) {
    sendMail(req.app.locals.config.mail, {
      to: user.email,
      subject: 'Hall Slot Cancelled by Admin',
      text: `Hall: ${hallName}\nDate: ${date}\nTime: ${startTime} - ${endTime}\nEvent: ${hallReq.eventName}\n\nBooking has been withdrawn by the admin.`,
    }).catch((err) => logger.warn(`Hall-withdrawn email failed: ${err.message}`));
  }
  return res.json({ message: emailed ? 'Hall booking withdrawn. The user is being emailed.' : 'Hall booking withdrawn.' });
});

module.exports = router;
