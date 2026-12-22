/** Booking rooms, labs and projectors. The acting user always comes from the login token (docs/DECISIONS.md). */
const express = require('express');
const router = express.Router();
const { auth, requirePermission, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const booking = require('../services/booking');
const { notifyFreed } = require('../lib/notify');

router.post('/bookings', auth, requirePermission('book'), validate(schemas.booking.create), async (req, res) => {
  const created = await booking.book(req.user, req.body);
  res.status(201).json({ message: 'Facility booked successfully', id: created._id });
});

// Free a booking: the booker's own, or any for an admin (the booker is then emailed).
router.delete('/bookings/:id', auth, requirePermission('releaseBooking'), validate(schemas.booking.byId), async (req, res) => {
  const freed = await booking.release(req.user, req.params.id);
  const emailed = isAdmin(req) && (await notifyFreed(req, { userId: freed.bookedBy }, freed));
  res.json({ message: emailed ? 'Booking freed. The user is being emailed.' : 'Booking freed.' });
});

// The periods of a date: the signed-in user's classes and bookings, or with ?classKey= (admins and
// CSEA) those of one class. Faculty and student reps always get their own.
router.get('/my-day', auth, requirePermission('viewMyDay'), validate(schemas.booking.myDay), async (req, res) => {
  res.json(await booking.dayFor(req.user, req.query.date, req.query.classKey));
});

module.exports = router;
