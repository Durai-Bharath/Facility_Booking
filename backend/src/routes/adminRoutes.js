const express = require('express');
const router = express.Router();
const User = require('../models/User');
const BookingHistory = require('../models/BookingHistory');
const Weektable = require('../models/Weektable');
const HallRequest = require('../models/HallRequest');
const AuditoriumRequest = require('../models/AuditoriumRequest');
const Reservation = require('../models/Reservation');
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

// Working dates from today on: weekdays of generated weeks plus special Saturdays, minus holidays.
router.get('/available-week-dates', auth, async (req, res) => {
  const today = time.todayStr();
  const mondays = await schedule.generatedMondays();
  const weekdays = mondays.flatMap((m) => [1, 2, 3, 4, 5].map((d) => time.dateInWeek(m, d)));
  const [specialDays, holidays] = await Promise.all([
    SpecialWorkingDay.find({ date: { $gte: today } }).lean(),
    HolidayDay.find({ date: { $gte: today } }).lean(),
  ]);
  const holidaySet = new Set(holidays.map((h) => h.date));
  const dates = [...new Set([...weekdays, ...specialDays.map((s) => s.date)])]
    .filter((d) => d >= today && !holidaySet.has(d))
    .sort();
  res.json(dates);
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
  res.json({ message: 'Holiday removed' });
});

// ─── Usage status ─────────────────────────────────────────────────────────────

// Who is using which facility on a date (shared availability for everyone who can book).
// `bookedBy` is the user who booked, or the faculty whose class it is.
router.get(
  '/usage-status',
  auth,
  requirePermission('viewAvailability'),
  validate(schemas.admin.usageStatus),
  async (req, res) => {
    const { date } = req.query;
    const usageMap = {};
    const add = (name, type, entry) => {
      if (!usageMap[name]) usageMap[name] = { name, type, usage: [] };
      usageMap[name].usage.push(entry);
    };

    const halls = await HallRequest.find({ date, status: 'accepted' }).select('-pdf').lean();
    for (const b of halls) {
      add(b.hallName, 'hall', { startTime: b.startTime, endTime: b.endTime, bookedBy: b.userId, eventName: b.eventName });
    }
    const auditoriums = await AuditoriumRequest.find({ date, status: 'accepted' }).select('-pdf').lean();
    for (const b of auditoriums) {
      add(b.venue, 'auditorium', { startTime: b.startTime, endTime: b.endTime, bookedBy: b.userId, eventName: b.eventName });
    }

    const rows = await booking.activeReservations({ date });
    rows.sort((a, b) => a.periodNo - b.periodNo);
    for (const r of rows) {
      add(r.facilityName, r.type, {
        periodNo: r.periodNo,
        ...schedule.PERIOD_TIMES[r.periodNo - 1],
        bookedBy: r.bookedBy || r.facultyId,
        source: r.source,
        courseCode: r.courseCode,
      });
    }
    res.json(usageMap);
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
  if (date >= time.todayStr()) {
    await schedule.syncTimetableReservations(await schedule.facultiesWithTimetables(), [date]);
  }
  return res.json(doc);
});

// Removing a special day removes its classes. Bookings already made for it are kept and counted.
router.delete('/special-days/:date', auth, adminOnly, validate(schemas.admin.dateParam), async (req, res) => {
  const { date } = req.params;
  await SpecialWorkingDay.deleteOne({ date });
  await Reservation.deleteMany({ source: 'timetable', date });
  const bookingsKept = await Reservation.countDocuments({ source: 'booking', date });
  res.json({ message: 'Special day removed', bookingsKept });
});

// ─── Generate weektables up to a date ────────────────────────────────────────

router.get('/weektable-coverage', auth, adminOnly, async (req, res) => {
  const latest = await Weektable.findOne({}).sort({ weekStart: -1 }).select('weekStart').lean();
  res.json({ latestWeekStart: latest ? time.fromStoredDate(latest.weekStart) : null });
});

router.post('/generate-weektables', auth, adminOnly, validate(schemas.admin.generateWeektables), async (req, res) => {
  const result = await schedule.ensureWeeks(req.body.tillDate);
  res.json({ success: true, ...result });
});

// ─── Admin frees a period slot and notifies the user ─────────────────────────

// Releases a booking, or cancels a timetabled class for that date only (Q3: admin override).
router.post('/free-slot-period', auth, adminOnly, validate(schemas.admin.freeSlotPeriod), async (req, res) => {
  const { facilityName, date, periodNo } = req.body;
  const { released, notify } = await booking.adminRelease({ facilityName, date, periodNo });

  const users = await User.find({ userId: { $in: notify } }).lean();
  for (const r of released.filter((row) => row.source === 'booking')) {
    const owner = users.find((u) => u.userId === r.bookedBy);
    if (owner) {
      await BookingHistory.create({
        userId: owner._id,
        userIdText: owner.userId,
        periodId: `${periodNo}-${time.dayOfWeek(date)}`,
        usageDate: time.toStoredDate(date),
        facility: { name: r.facilityName, type: r.type, free: true },
      });
    }
  }

  const mailConfig = req.app.locals.config.mail;
  for (const user of users.filter((u) => u.email)) {
    sendMail(mailConfig, {
      to: user.email,
      subject: 'Slot Freed by Admin',
      text: `Booking cancelled:\nFacility: ${facilityName}\nDate: ${date}\nPeriod: ${periodNo}\n\nThe booking has been freed by the admin.`,
    }).catch((err) => logger.warn(`Slot-freed email failed: ${err.message}`));
  }
  const emailed = mailConfig.enabled && users.some((u) => u.email);
  res.json({ message: emailed ? 'Slot freed. The user is being emailed.' : 'Slot freed.' });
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
