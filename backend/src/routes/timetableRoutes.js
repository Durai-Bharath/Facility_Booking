/** Class timetables: admins work on any class, student reps on their own (services/timetable.js). */
const express = require('express');
const router = express.Router();
const { auth, requirePermission, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const { notifyFreed } = require('../lib/notify');
const timetable = require('../services/timetable');

const S = schemas.timetable;
const canEdit = [auth, requirePermission('editTimetable')];
const canFree = [auth, requirePermission('freeClass')];

// The weekly timetable of one class. Student reps always get their own class.
router.get('/timetable', canEdit, validate(S.get), async (req, res) => {
  res.json(await timetable.getTimetable(req.user, req.query));
});

// Dropdown choices for one weekly period, marking faculty and rooms another class already uses.
router.get('/timetable/options', canEdit, validate(S.options), async (req, res) => {
  res.json(await timetable.getOptions(req.query));
});

// `keptBookings` lists existing bookings of the room; the class gives way to them on those dates.
router.post('/timetable/entries', canEdit, validate(S.create), async (req, res) => {
  res.status(201).json(await timetable.addEntry(req.user, req.body));
});

router.put('/timetable/entries/:id', canEdit, validate(S.update), async (req, res) => {
  res.json(await timetable.updateEntry(req.user, req.params.id, req.body));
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
router.post('/timetable/entries/:id/free', canFree, validate(S.onDate), async (req, res) => {
  const { date } = req.body;
  const cls = await timetable.freeClass(req.user, req.params.id, date);
  const emailed = isAdmin(req)
    && (await notifyFreed(req, { $or: [{ userId: cls.facultyId }, { classKey: cls.classKey }] }, { ...cls, date }));
  res.json({ message: `${cls.facilityName} is free on ${date}.${emailed ? ' The people affected are being emailed.' : ''}` });
});

router.post('/timetable/entries/:id/restore', canFree, validate(S.onDate), async (req, res) => {
  const cls = await timetable.restoreClass(req.user, req.params.id, req.body.date);
  res.json({ message: `${cls.facilityName} is reserved for the class again on ${req.body.date}.` });
});

module.exports = router;
