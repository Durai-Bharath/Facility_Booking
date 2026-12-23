const express = require('express');
const router = express.Router();
const HallRequest = require('../models/HallRequest');
const HolidayDay = require('../models/HolidayDay');
const Facility = require('../models/Facility');
const { auth, adminOnly, requirePermission, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { serializeRequest, WITHOUT_PDF_BYTES } = require('../lib/serializeRequest');
const { sendRequestPdf } = require('../lib/requestPdf');
const { findPage } = require('../lib/paging');
const { escapeRegex } = require('../lib/escapeRegex');
const schemas = require('../validators/schemas');
const requests = require('../services/requests');
const { KINDS } = require('../constants/facilityTypes');
const { keysOfKind } = require('../services/facilityTypes');
const { namesOf } = require('../services/people');
const { singlePdf } = require('../middleware/upload');

/** Hall requests as the API returns them, with the requester's name. */
async function present(list) {
  const nameOf = await namesOf(list.map((r) => r.userId));
  return list.map((r) => ({ ...serializeRequest(r), userName: nameOf(r.userId) }));
}

/** Tells the requester the decision, and everyone whose overlapping request it rejected. */
async function notifyOutcome(notify, { request, overlapped }) {
  const outcome = { accepted: notify.hallConfirmed, rejected: notify.hallRejected, withdrawn: notify.hallWithdrawn }[request.status];
  await outcome(request);
  await notify.hallsOverlapped(overlapped);
}

// Book a hall. Admins and faculty book directly (status 'accepted'); CSEA and student reps send a request with a
// supporting PDF for the admin to decide (status 'pending'). The requester is the signed-in user.
router.post(
  '/hall-request',
  auth,
  requirePermission('requestHall'),
  singlePdf('pdf'),
  validate(schemas.requests.createHall),
  async (req, res) => {
    const { hallName, date } = req.body;
    if (!req.file && !requests.booksDirectly(req.user)) {
      return res.status(400).json({ error: 'Supporting PDF is required', code: 'BAD_REQUEST' });
    }

    const hall = await Facility.exists({ name: hallName, type: { $in: await keysOfKind(KINDS.HALL) }, bookable: true });
    if (!hall) return res.status(404).json({ error: `No bookable hall named "${hallName}"`, code: 'NOT_FOUND' });

    const holiday = await HolidayDay.findOne({ date });
    if (holiday) return res.status(400).json({ error: `${date} is a holiday${holiday.label ? `: ${holiday.label}` : ''}`, code: 'BAD_REQUEST' });

    const result = await requests.submit(req.user, {
      ...req.body,
      ...(req.file && { pdf: { data: req.file.buffer, contentType: req.file.mimetype } }),
    });
    const { notify } = req.app.locals;
    if (result.request.status === 'pending') await notify.hallRequested(result.request);
    else await notifyOutcome(notify, result);
    return res.json({ success: true, status: result.request.status });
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
    const list = await HallRequest.find(filter).select(WITHOUT_PDF_BYTES).sort({ bookedAt: -1 }).lean();
    return res.json(await present(list));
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
    const page = await findPage(
      res,
      HallRequest.find(filter).select(WITHOUT_PDF_BYTES).sort({ bookedAt: -1, _id: -1 }).lean(),
      HallRequest.countDocuments(filter),
      req.query,
    );
    return res.json(await present(page));
  },
);

// Admin decision on a hall request (accept / reject / withdraw).
// Accepting re-checks overlaps under a lock, rejects overlapping pending requests. Everyone affected is notified.
router.post(
  '/hall-requests/:id/status',
  auth,
  adminOnly,
  validate(schemas.requests.setHallStatus),
  async (req, res) => {
    const result = await requests.decide(req.params.id, req.body.status);
    await notifyOutcome(req.app.locals.notify, result);
    return res.json({ success: true });
  },
);

// The requester withdraws their own request (pending, or accepted before the event starts).
router.post(
  '/hall-requests/:id/withdraw',
  auth,
  requirePermission('requestHall'),
  validate(schemas.requests.withdraw),
  async (req, res) => {
    await requests.withdrawOwn(req.params.id, req.user);
    return res.json({ success: true });
  },
);

// The supporting PDF of one request: the admin's, or the requester's own.
router.get(
  '/hall-requests/:id/pdf',
  auth,
  requirePermission('viewRequestsAndHistory'),
  validate(schemas.requests.pdf),
  sendRequestPdf,
);

// Accepted bookings for a hall on a date (availability). Supporting documents are never included.
router.get(
  '/hall-requests/slots',
  auth,
  requirePermission('viewAvailability'),
  validate(schemas.requests.hallSlots),
  async (req, res) => {
    const { hallName, date } = req.query;
    const bookings = await HallRequest.find({ hallName, date, status: 'accepted' }).select(WITHOUT_PDF_BYTES).lean();
    return res.json(await present(bookings));
  },
);

module.exports = router;
