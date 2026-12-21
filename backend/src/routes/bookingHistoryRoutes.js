const express = require('express');
const router = express.Router();
const BookingHistory = require('../models/BookingHistory');
const { auth } = require('../middleware/auth');

// NOTE: readable by every logged-in user and builds a regex from user input (audit H1, H4) — Phase 2.
router.get('/booking-history', auth, async (req, res) => {
  const { facilityName, date } = req.query;
  const filter = {};
  if (facilityName) filter['facility.name'] = { $regex: facilityName, $options: 'i' };
  if (date) {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(date);
    end.setHours(23, 59, 59, 999);
    filter.date = { $gte: start, $lte: end };
  }
  try {
    const history = await BookingHistory.find(filter).populate('userId', 'userId').sort({ date: -1 });
    return res.json(history);
  } catch {
    return res.status(500).json({ error: 'Could not fetch booking history' });
  }
});

module.exports = router;
