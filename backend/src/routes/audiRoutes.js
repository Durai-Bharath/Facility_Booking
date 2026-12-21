const express = require('express');
const router = express.Router();
const AuditoriumRequest = require('../models/AuditoriumRequest');
const { auth, adminOnly, requirePermission, isAdmin } = require('../middleware/auth');
const { singlePdf } = require('../middleware/upload');
const { validate } = require('../middleware/validate');
const { serializeRequest } = require('../lib/serializeRequest');
const schemas = require('../validators/schemas');

// Submit an auditorium request (Faculty, Secretary). The requester is the signed-in user.
router.post(
  '/audi-request',
  auth,
  requirePermission('requestAuditorium'),
  singlePdf('pdf'),
  validate(schemas.requests.createAuditorium),
  async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Supporting PDF is required' });
    const { date, startTime, endTime, eventName, venue, additionalInfo } = req.body;
    await AuditoriumRequest.create({
      userId: req.user.userId,
      date,
      startTime,
      endTime,
      eventName,
      venue,
      additionalInfo,
      pdf: { data: req.file.buffer, contentType: req.file.mimetype },
    });
    return res.json({ message: 'Booking submitted successfully' });
  },
);

// List auditorium requests. Admins see all (optionally ?userId=); everyone else only their own.
router.get(
  '/audi-requests',
  auth,
  requirePermission('viewRequestsAndHistory'),
  validate(schemas.requests.listAuditorium),
  async (req, res) => {
    const { status } = req.query;
    const filter = {};
    if (status) filter.status = status;
    const userId = isAdmin(req) ? req.query.userId : req.user.userId;
    if (userId) filter.userId = userId;
    const requests = await AuditoriumRequest.find(filter).sort({ bookedAt: -1 });
    return res.json(requests.map((r) => serializeRequest(r, { includePdf: true })));
  },
);

router.post(
  '/audi-requests/:id/status',
  auth,
  adminOnly,
  validate(schemas.requests.setAuditoriumStatus),
  async (req, res) => {
    const updated = await AuditoriumRequest.findByIdAndUpdate(req.params.id, { status: req.body.status });
    if (!updated) return res.status(404).json({ error: 'Request not found' });
    return res.json({ success: true });
  },
);

module.exports = router;
