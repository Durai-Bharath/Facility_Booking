/**
 * "Today's periods" booking: book a room, lab or projector for one of the current week's periods,
 * or free your own booking. The acting user always comes from the login token (docs/DECISIONS.md).
 */
const express = require('express');
const router = express.Router();
const { auth, requirePermission } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const time = require('../lib/campusTime');
const booking = require('../services/booking');

const canBook = [auth, requirePermission('bookTodayPeriods')];

/** "<periodNo>-<day>" in the current week → { date, periodNo }. */
function currentWeekSlot(periodId) {
  const [periodNo, day] = periodId.split('-').map(Number);
  return { date: time.dateInWeek(time.currentMonday(), day), periodNo };
}

router.post('/book-projector', canBook, validate(schemas.booking.bookProjector), async (req, res) => {
  const { periodId, projectorName } = req.body;
  await booking.book(req.user, { ...currentWeekSlot(periodId), facilityName: projectorName, type: 'projector' });
  res.json({ success: true });
});

function bookSpace(type) {
  const nameField = type === 'room' ? 'roomName' : 'labName';
  return [
    ...canBook,
    validate(type === 'room' ? schemas.booking.bookRoom : schemas.booking.bookLab),
    async (req, res) => {
      const { periodId, courseCode, facultyId } = req.body;
      await booking.book(req.user, {
        ...currentWeekSlot(periodId),
        facilityName: req.body[nameField],
        type,
        courseCode,
        facultyId,
      });
      res.json({ success: true });
    },
  ];
}

router.post('/book-room', bookSpace('room'));
router.post('/book-lab', bookSpace('lab'));

// Frees only what the user booked themselves (Q3). Admins free anything from the admin dashboard.
router.post('/free-period/:periodId', canBook, validate(schemas.booking.freePeriod), async (req, res) => {
  const freed = await booking.free(req.user, currentWeekSlot(req.params.periodId));
  res.json({ success: true, freed });
});

module.exports = router;
