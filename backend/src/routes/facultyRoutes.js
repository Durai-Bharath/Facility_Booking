/** Date-based booking (Faculty, Secretary, Student Rep): any working date within the booking window. */
const express = require('express');
const router = express.Router();
const Facility = require('../models/Facility');
const { auth, requirePermission } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const schedule = require('../services/schedule');
const booking = require('../services/booking');

// Facilities the signed-in user could book at a date and slot (0–7), each with a `free` flag.
// If the user's period already has a room or lab only projectors are offered; if it also has a projector, nothing.
router.get(
  '/facilities/available',
  auth,
  requirePermission('viewAvailability'),
  validate(schemas.booking.availableByDate),
  async (req, res) => {
    const { date, slot } = req.query;
    const periodNo = slot + 1;
    const patternDay = await booking.workingDayOrFail(date);
    await schedule.ensureWeekOf(date);

    const period = await schedule.dayPeriod(schedule.createContext(), req.user.userId, date, patternDay, periodNo);
    const taken = new Set((await booking.activeReservations({ date, periodNo })).map((r) => r.facilityName));
    const facilities = await Facility.find({ bookable: true, type: { $in: ['room', 'lab', 'projector'] } }).lean();

    let offered = facilities;
    if (period.roomNo || period.lab) offered = period.projector ? [] : facilities.filter((f) => f.type === 'projector');
    res.json(offered.map((f) => ({ ...f, free: !taken.has(f.name) })));
  },
);

// Book a facility for the signed-in user (any userId in the body is ignored).
router.post(
  '/facilities/book',
  auth,
  requirePermission('bookByDate'),
  validate(schemas.booking.bookByDate),
  async (req, res) => {
    const { date, slot, facility, type } = req.body;
    await booking.book(req.user, { date, periodNo: slot + 1, facilityName: facility, type });
    res.json({ message: 'Facility booked successfully' });
  },
);

module.exports = router;
