const express = require('express');
const router = express.Router();
const HallRequest = require('../models/HallRequest');
const HolidayDay = require('../models/HolidayDay');
const User = require('../models/User');
const Facility = require('../models/Facility');
const { auth, adminOnly, requirePermission, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { serializeRequest } = require('../lib/serializeRequest');
const { escapeRegex } = require('../lib/escapeRegex');
const schemas = require('../validators/schemas');
const { singlePdf } = require('../middleware/upload');
const { sendMail } = require('../lib/mailer');
const { buildHallReceiptPdf } = require('../lib/receiptPdf');
const logger = require('../lib/logger');

async function sendReceiptEmail(mailConfig, toEmail, booking) {
  if (!mailConfig.enabled) return;
  const pdfBuffer = await buildHallReceiptPdf(booking);
  await sendMail(mailConfig, {
    to: toEmail,
    subject: `Hall Booking Confirmed — ${booking.hallName} on ${booking.date}`,
    text: `Your booking for ${booking.hallName} on ${booking.date} (${booking.startTime}–${booking.endTime}) has been confirmed. Please find the receipt attached.`,
    attachments: [{ filename: 'HallBookingReceipt.pdf', content: pdfBuffer, contentType: 'application/pdf' }],
  });
}

// Submit a hall booking request (Faculty, Secretary, Student Rep). The requester is the signed-in user.
router.post(
  '/hall-request',
  auth,
  requirePermission('requestHall'),
  singlePdf('pdf'),
  validate(schemas.requests.createHall),
  async (req, res) => {
    const { hallName, date, startTime, endTime, eventName } = req.body;
    if (!req.file) return res.status(400).json({ error: 'Supporting PDF is required' });

    const hall = await Facility.exists({ name: hallName, type: 'hall', bookable: true });
    if (!hall) return res.status(404).json({ error: `No bookable hall named "${hallName}"` });

    const holiday = await HolidayDay.findOne({ date });
    if (holiday) return res.status(400).json({ error: `${date} is a holiday${holiday.label ? `: ${holiday.label}` : ''}` });

    if (req.user.role === 'student_rep') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const target = new Date(`${date}T12:00:00`);
      target.setHours(0, 0, 0, 0);
      const diffDays = (target - today) / 86400000;
      if (diffDays < 0 || diffDays > 6) {
        return res.status(400).json({ error: 'Student rep can only book halls within 7 days from today' });
      }
    }

    const overlap = await HallRequest.exists({
      hallName,
      date,
      status: 'accepted',
      startTime: { $lt: endTime },
      endTime: { $gt: startTime },
    });
    if (overlap) return res.status(409).json({ error: 'Hall already booked for this time slot' });

    await HallRequest.create({
      userId: req.user.userId,
      hallName,
      date,
      startTime,
      endTime,
      eventName,
      pdf: { data: req.file.buffer, contentType: req.file.mimetype },
    });
    return res.json({ success: true });
  },
);

// List hall requests. Admins see all (optionally ?userId=); everyone else only their own.
router.get(
  '/hall-requests',
  auth,
  requirePermission('viewRequestsAndHistory'),
  validate(schemas.requests.listHall),
  async (req, res) => {
    const { status } = req.query;
    const filter = {};
    if (status) filter.status = status;
    const userId = isAdmin(req) ? req.query.userId : req.user.userId;
    if (userId) filter.userId = userId;
    const requests = await HallRequest.find(filter).sort({ bookedAt: -1 });
    return res.json(requests.map((r) => serializeRequest(r, { includePdf: true })));
  },
);

// Search hall requests by hall name / date (admin history page). Non-admins only search their own.
router.get(
  '/hall-requests/filter',
  auth,
  requirePermission('viewRequestsAndHistory'),
  validate(schemas.requests.filterHall),
  async (req, res) => {
    const filter = {};
    if (!isAdmin(req)) filter.userId = req.user.userId;
    if (req.query.hallName) filter.hallName = { $regex: escapeRegex(req.query.hallName), $options: 'i' };
    if (req.query.date) filter.date = req.query.date;
    const requests = await HallRequest.find(filter).sort({ bookedAt: -1 });
    return res.json(requests.map((r) => serializeRequest(r, { includePdf: false })));
  },
);

// Update the status of a hall request (admin).
// Accepting auto-rejects overlapping pending requests and emails a PDF receipt to the requester.
// NOTE: does not yet re-check overlap with already-accepted requests (audit C3) — Phase 3.
router.post(
  '/hall-requests/:id/status',
  auth,
  adminOnly,
  validate(schemas.requests.setHallStatus),
  async (req, res) => {
    const { status } = req.body;
    const target = await HallRequest.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!target) return res.status(404).json({ error: 'Request not found' });

    if (status === 'accepted') {
      await HallRequest.updateMany(
        {
          _id: { $ne: target._id },
          hallName: target.hallName,
          date: target.date,
          status: 'pending',
          startTime: { $lt: target.endTime },
          endTime: { $gt: target.startTime },
        },
        { status: 'rejected' },
      );

      // Email the receipt without blocking the response
      const mailConfig = req.app.locals.config.mail;
      User.findOne({ userId: target.userId })
        .then((user) => (user?.email ? sendReceiptEmail(mailConfig, user.email, target) : undefined))
        .catch((err) => logger.warn(`Receipt email for hall request ${target._id} failed: ${err.message}`));
    }

    return res.json({ success: true });
  },
);

// Accepted bookings for a hall on a date (availability). Supporting documents are never included.
router.get(
  '/hall-requests/slots',
  auth,
  requirePermission('viewAvailability'),
  validate(schemas.requests.hallSlots),
  async (req, res) => {
    const { hallName, date } = req.query;
    const bookings = await HallRequest.find({ hallName, date, status: 'accepted' });
    return res.json(bookings.map((r) => serializeRequest(r, { includePdf: false })));
  },
);

module.exports = router;
