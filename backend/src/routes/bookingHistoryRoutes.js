const express = require('express');
const router = express.Router();
const BookingHistory = require('../models/BookingHistory');
const { auth, requirePermission, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { escapeRegex } = require('../lib/escapeRegex');
const schemas = require('../validators/schemas');
const { findPage } = require('../lib/paging');

// Booking history, newest first, one page at a time: admins see everyone's, other roles only their own.
router.get(
  '/booking-history',
  auth,
  requirePermission('viewRequestsAndHistory'),
  validate(schemas.history.list),
  async (req, res) => {
    const { facilityName, facilityType, date } = req.query;
    const filter = {};
    if (!isAdmin(req)) filter.userId = req.user.id;
    if (facilityName) filter['facility.name'] = { $regex: escapeRegex(facilityName), $options: 'i' };
    if (facilityType) filter['facility.type'] = facilityType;
    if (date) {
      // Entries made on that campus (IST) day
      const start = new Date(`${date}T00:00:00+05:30`);
      filter.date = { $gte: start, $lt: new Date(start.getTime() + 86400000) };
    }
    const history = await findPage(
      res,
      BookingHistory.find(filter).populate('userId', 'userId name').sort({ date: -1, _id: -1 }).lean(),
      BookingHistory.countDocuments(filter),
      req.query,
    );
    // History outlives deleted users (Q10); show who it was.
    return res.json(
      history.map((h) => ({
        ...h,
        userId: h.userId || { userId: h.userIdText ? `${h.userIdText} (deleted)` : '(deleted user)' },
      })),
    );
  },
);

module.exports = router;
