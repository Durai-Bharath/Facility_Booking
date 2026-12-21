/** Availability for the today's-periods page: which rooms, labs and projectors are taken in a period this week. */
const express = require('express');
const router = express.Router();
const Facility = require('../models/Facility');
const { auth, requirePermission } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const time = require('../lib/campusTime');
const booking = require('../services/booking');

const guard = [auth, requirePermission('viewAvailability'), validate(schemas.booking.availability)];

async function takenNames(periodId) {
  const [periodNo, day] = periodId.split('-').map(Number);
  const date = time.dateInWeek(time.currentMonday(), day);
  return new Set((await booking.activeReservations({ date, periodNo })).map((r) => r.facilityName));
}

function listWithStatus(type) {
  return async (req, res) => {
    const taken = await takenNames(req.query.periodId);
    const facilities = await Facility.find({ type, bookable: true }).lean();
    res.json(facilities.map((f) => ({ name: f.name, type: f.type, free: !taken.has(f.name) })));
  };
}

router.get('/rooms', guard, listWithStatus('room'));
router.get('/labs', guard, listWithStatus('lab'));

// Projectors in use in the period (the page combines this with /facilities/projectors).
router.get('/projectors', guard, async (req, res) => {
  const taken = await takenNames(req.query.periodId);
  const projectors = await Facility.find({ type: 'projector' }).lean();
  res.json(projectors.filter((p) => taken.has(p.name)).map((p) => ({ name: p.name, type: 'projector' })));
});

module.exports = router;
