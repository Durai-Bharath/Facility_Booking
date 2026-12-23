/** Class timetables: admins work on any class, student reps on their own (services/timetable.js). */
const express = require('express');
const router = express.Router();
const { auth, requirePermission } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const timetable = require('../services/timetable');
const { optionsOn } = require('../services/booking');

const S = schemas.timetable;
const canEdit = [auth, requirePermission('editTimetable')];
const canFree = [auth, requirePermission('freeClass')];

// The weekly timetable of one class. Student reps always get their own class.
router.get('/timetable', canEdit, validate(S.get), async (req, res) => {
  res.json(await timetable.getTimetable(req.user, req.query));
});

// Dropdown choices for a period, every week (semesterId and day) or on one date. Marks what is already used, and
// counts the pending requests for each facility.
router.get('/timetable/options', auth, requirePermission('viewChoices'), validate(S.options), async (req, res) => {
  res.json(req.query.date ? await optionsOn(req.user, req.query) : await timetable.getOptions(req.query));
});

/** Tells the people whose pending requests the class overrode, and returns the rest for the response. */
async function tellOverridden(req, { rejected, ...result }) {
  await req.app.locals.notify.requestsOverridden(rejected);
  return result;
}

// `keptBookings` lists existing bookings of its facilities; the class gives way to them on those dates.
router.post('/timetable/entries', canEdit, validate(S.create), async (req, res) => {
  res.status(201).json(await tellOverridden(req, await timetable.addEntry(req.user, req.body)));
});

router.put('/timetable/entries/:id', canEdit, validate(S.update), async (req, res) => {
  res.json(await tellOverridden(req, await timetable.updateEntry(req.user, req.params.id, req.body)));
});

router.delete('/timetable/entries/:id', canEdit, validate(S.byId), async (req, res) => {
  await timetable.removeEntry(req.user, req.params.id);
  res.json({ message: 'Class removed from the timetable' });
});

// Upcoming dates of a weekly class and whether each is on, freed or given way to a booking.
router.get('/timetable/entries/:id/dates', canEdit, validate(S.byId), async (req, res) => {
  res.json(await timetable.getEntryDates(req.user, req.params.id));
});

// Free the room on one date; the class keeps it in all other weeks.
router.post('/timetable/entries/:id/free', canFree, validate(S.free), async (req, res) => {
  const { date, reason } = req.body;
  const cls = await timetable.freeClass(req.user, req.params.id, date);
  const emailed = await req.app.locals.notify.classFreed({ ...cls, date }, req.user, reason);
  res.json({ message: `${cls.facilityName} is free on ${date}.${emailed ? ' The class\'s faculty member and reps are being emailed.' : ''}` });
});

router.post('/timetable/entries/:id/restore', canFree, validate(S.onDate), async (req, res) => {
  const { date } = req.body;
  const cls = await timetable.restoreClass(req.user, req.params.id, date);
  await req.app.locals.notify.classRestored({ ...cls, date }, req.user);
  res.json({ message: `${cls.facilityName} is reserved for the class again on ${date}.` });
});

module.exports = router;
