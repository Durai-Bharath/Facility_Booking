/**
 * "Today's periods" booking: book a room, lab or projector for one of the current week's periods,
 * or free a booking. The acting user always comes from the login token (docs/DECISIONS.md).
 */
const express = require('express');
const router = express.Router();
const { getCurrentWeekStart, localDateStr, checkHoliday, propagatePeriodUpdate } = require('../utils');
const Weektable = require('../models/Weektable');
const Facility = require('../models/Facility');
const BookingHistory = require('../models/BookingHistory');
const { auth, requirePermission } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');

const canBook = [auth, requirePermission('bookTodayPeriods')];

/** Calendar date (local midnight) of a weekday periodId ("<periodNo>-<day>") in the current week. */
function periodDate(periodId) {
  const day = Number(periodId.split('-')[1]); // 1=Mon…5=Fri
  const date = getCurrentWeekStart();
  date.setDate(date.getDate() + day - 1);
  return date;
}

function sendError(res, status, error) {
  return res.status(status).json({ error });
}

/**
 * Shared preconditions for booking: not a holiday, the facility exists and is bookable,
 * and the user's own period for this week exists. Returns { period, weektable, weekStart, usageDate } or sends an error.
 */
async function loadBookingContext(req, res, { facilityName, facilityType }) {
  const { periodId } = req.body;
  const usageDate = periodDate(periodId);
  const holiday = await checkHoliday(localDateStr(usageDate));
  if (holiday) {
    sendError(res, 400, `${holiday.date} is a holiday${holiday.label ? `: ${holiday.label}` : ''}`);
    return null;
  }

  const facility = await Facility.exists({ name: facilityName, type: facilityType, bookable: true });
  if (!facility) {
    sendError(res, 404, `No bookable ${facilityType} named "${facilityName}"`);
    return null;
  }

  const weekStart = getCurrentWeekStart();
  const weektable = await Weektable.findOne({ userId: req.user.userId, weekStart });
  if (!weektable) {
    sendError(res, 404, 'Weektable not found');
    return null;
  }
  const period = weektable.periods.find((p) => p.periodId === periodId);
  if (!period) {
    sendError(res, 404, 'Period not found in weektable');
    return null;
  }
  return { period, weektable, weekStart, usageDate };
}

async function recordHistory(req, { periodId, usageDate, name, type, free }) {
  await BookingHistory.create({ userId: req.user.id, periodId, usageDate, facility: { name, type, free } });
}

// ── Projector ────────────────────────────────────────────────────────────────

router.post('/book-projector', canBook, validate(schemas.booking.bookProjector), async (req, res) => {
  const { periodId, projectorName } = req.body;
  const ctx = await loadBookingContext(req, res, { facilityName: projectorName, facilityType: 'projector' });
  if (!ctx) return undefined;
  const { period, weektable, weekStart, usageDate } = ctx;
  if (period.projector) return sendError(res, 409, 'Projector already booked for this period');

  period.projector = projectorName;
  await weektable.save();
  await propagatePeriodUpdate(weekStart, periodId, period.courseCode || '', req.user.userId, (p) => {
    p.projector = projectorName;
  });
  await recordHistory(req, { periodId, usageDate, name: projectorName, type: 'projector', free: false });
  return res.json({ success: true });
});

// ── Room / lab ───────────────────────────────────────────────────────────────

function bookSpace(type) {
  const nameField = type === 'room' ? 'roomName' : 'labName';
  const periodField = type === 'room' ? 'roomNo' : 'lab';
  const schema = type === 'room' ? schemas.booking.bookRoom : schemas.booking.bookLab;

  return [
    ...canBook,
    validate(schema),
    async (req, res) => {
      const { periodId, staffName, courseCode } = req.body;
      const facilityName = req.body[nameField];
      const ctx = await loadBookingContext(req, res, { facilityName, facilityType: type });
      if (!ctx) return undefined;
      const { period, weektable, weekStart, usageDate } = ctx;

      // A period that already has a room or lab (e.g. a timetabled class) is not overwritten.
      if (!period.free) return sendError(res, 409, 'This period already has a room or lab');

      const effectiveCourseCode = courseCode || period.courseCode || '';
      period.free = false;
      period[periodField] = facilityName;
      period.staffName = staffName || '';
      period.courseCode = effectiveCourseCode;
      await weektable.save();

      await propagatePeriodUpdate(weekStart, periodId, effectiveCourseCode, req.user.userId, (p) => {
        p.free = false;
        p[periodField] = facilityName;
        p.staffName = staffName || '';
      });
      await recordHistory(req, { periodId, usageDate, name: facilityName, type, free: false });
      return res.json({ success: true });
    },
  ];
}

router.post('/book-room', bookSpace('room'));
router.post('/book-lab', bookSpace('lab'));

// ── Free ─────────────────────────────────────────────────────────────────────

/**
 * True when the most recent history entry for this facility, period and week is a booking made by this user,
 * i.e. the user made the booking and nobody has freed it since. Timetabled classes have no such entry.
 */
async function userOwnsBooking(userObjectId, { periodId, facilityName, weekStart }) {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const latest = await BookingHistory.findOne({
    periodId,
    'facility.name': facilityName,
    usageDate: { $gte: weekStart, $lt: weekEnd },
  }).sort({ date: -1, _id: -1 });
  return Boolean(latest && latest.facility.free === false && latest.userId.equals(userObjectId));
}

// Frees only what the user booked themselves (docs/DECISIONS.md Q3). Timetabled classes and other users'
// bookings can only be freed by an admin, through the admin dashboard.
router.post('/free-period/:periodId', canBook, validate(schemas.booking.freePeriod), async (req, res) => {
  const { periodId } = req.params;
  const weekStart = getCurrentWeekStart();
  const weektable = await Weektable.findOne({ userId: req.user.userId, weekStart });
  if (!weektable) return sendError(res, 404, 'Weektable not found');
  const period = weektable.periods.find((p) => p.periodId === periodId);
  if (!period) return sendError(res, 404, 'Period not found in weektable');

  const candidates = [
    { field: 'roomNo', type: 'room' },
    { field: 'lab', type: 'lab' },
    { field: 'projector', type: 'projector' },
  ].filter(({ field }) => period[field]);
  if (candidates.length === 0) return sendError(res, 400, 'Nothing is booked for this period');

  const owned = [];
  for (const candidate of candidates) {
    const facilityName = period[candidate.field];
    if (await userOwnsBooking(req.user.id, { periodId, facilityName, weekStart })) {
      owned.push({ ...candidate, name: facilityName });
    }
  }
  if (owned.length === 0) {
    return res.status(403).json({
      error: 'You can only free bookings you made yourself. Ask an admin to free timetabled classes or other bookings.',
      code: 'FORBIDDEN',
    });
  }

  const release = (p) => {
    for (const { field, name } of owned) {
      if (p[field] === name) p[field] = '';
    }
    if (!p.roomNo && !p.lab) {
      p.free = true;
      p.staffName = ''; // courseCode is a timetable property and is kept
    }
  };
  release(period);
  await weektable.save();
  await propagatePeriodUpdate(weekStart, periodId, period.courseCode || '', req.user.userId, release);

  const usageDate = periodDate(periodId);
  for (const { name, type } of owned) {
    await recordHistory(req, { periodId, usageDate, name, type, free: true });
  }
  return res.json({ success: true, freed: owned.map(({ name, type }) => ({ name, type })) });
});

module.exports = router;
