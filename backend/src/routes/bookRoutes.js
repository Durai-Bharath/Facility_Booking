/** Academic bookings by period (services/booking.js). The acting user always comes from the login token. */
const express = require('express');
const router = express.Router();
const { auth, requirePermission } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const schemas = require('../validators/schemas');
const booking = require('../services/booking');

// Book a facility for one period on one date. Student reps also say for which course and faculty member.
router.post('/bookings', auth, requirePermission('book'), validate(schemas.booking.create), async (req, res) => {
  const { reservation, rejected } = await booking.book(req.user, req.body);
  await req.app.locals.notify.requestsOverridden(rejected);
  res.status(201).json({ message: 'Facility booked successfully', id: reservation._id });
});

// Free a booking: one's own, or any for an admin. The booker is emailed when someone else frees it.
router.delete('/bookings/:id', auth, requirePermission('releaseBooking'), validate(schemas.booking.release), async (req, res) => {
  const freed = await booking.release(req.user, req.params.id);
  const emailed = freed.bookedBy !== req.user.userId && (await req.app.locals.notify.bookingFreed(freed, req.user, req.body.reason));
  res.json({ message: emailed ? 'Booking freed. The user is being emailed.' : 'Booking freed.' });
});

// Classes, bookings and events of the signed-in faculty member or student rep on any date.
router.get('/my-day', auth, requirePermission('viewMyDay'), validate(schemas.booking.myDay), async (req, res) => {
  res.json(await booking.myDay(req.user, req.query.date));
});

// Bookings from now on that the signed-in faculty member or student rep takes part in.
router.get('/my-bookings', auth, requirePermission('viewMyDay'), async (req, res) => {
  res.json(await booking.upcomingBookings(req.user));
});

module.exports = router;
