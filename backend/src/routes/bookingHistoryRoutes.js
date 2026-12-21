const express = require('express');
const router = express.Router();
const BookingHistory = require('../models/BookingHistory');
const { auth, requirePermission, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { escapeRegex } = require('../lib/escapeRegex');
const schemas = require('../validators/schemas');

// Booking history: admins see everyone's, other roles only their own.
router.get(
  '/booking-history',
  auth,
  requirePermission('viewRequestsAndHistory'),
  validate(schemas.history.list),
  async (req, res) => {
    const { facilityName, date } = req.query;
    const filter = {};
    if (!isAdmin(req)) filter.userId = req.user.id;
    if (facilityName) filter['facility.name'] = { $regex: escapeRegex(facilityName), $options: 'i' };
    if (date) {
      const start = new Date(`${date}T00:00:00`);
      const end = new Date(`${date}T23:59:59.999`);
      filter.date = { $gte: start, $lte: end };
    }
    const history = await BookingHistory.find(filter).populate('userId', 'userId').sort({ date: -1 });
    return res.json(history);
  },
);

module.exports = router;
