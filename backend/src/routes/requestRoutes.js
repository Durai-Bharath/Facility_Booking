/** Event bookings, and the requests the admin decides (services/requests.js). The acting user always comes from the login token. */
const express = require('express');
const router = express.Router();
const FacilityRequest = require('../models/FacilityRequest');
const { auth, adminOnly, requirePermission, isAdmin } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { serializeRequest, WITHOUT_PDF_BYTES } = require('../lib/serializeRequest');
const { sendRequestPdf } = require('../lib/requestPdf');
const { findPage } = require('../lib/paging');
const { escapeRegex } = require('../lib/escapeRegex');
const schemas = require('../validators/schemas');
const requests = require('../services/requests');
const { describeEntries } = require('../services/timetable');
const { namesOf } = require('../services/people');
const { singlePdf } = require('../middleware/upload');

const S = schemas.requests;

/** Requests as the API returns them, with the names of the requester, course, faculty member and class. */
async function present(list) {
  const [nameOf, described] = await Promise.all([namesOf(list.map((r) => r.userId)), describeEntries(list)]);
  return described.map((r) => ({ ...serializeRequest(r), userName: nameOf(r.userId) }));
}

/** Tells the requester the decision, and everyone whose pending request it overrode. */
async function notifyOutcome(notify, { request, rejected }) {
  const outcome = { accepted: notify.requestAccepted, rejected: notify.requestRejected, withdrawn: notify.requestWithdrawn }[request.status];
  await outcome(request);
  await notify.requestsOverridden(rejected);
}

// Book any facility for an event, for a time range. Faculty (with a supporting PDF) and admins: status 'accepted'
// at once. CSEA (with a PDF): status 'pending' until the admin decides.
router.post('/event-bookings', auth, requirePermission('bookEvent'), singlePdf('pdf'), validate(S.createEvent), async (req, res) => {
  const result = await requests.submitEvent(req.user, {
    ...req.body,
    ...(req.file && { pdf: { data: req.file.buffer, contentType: req.file.mimetype } }),
  });
  const { notify } = req.app.locals;
  if (result.request.status === 'pending') await notify.requestSent(result.request);
  else await notifyOutcome(notify, result);
  res.status(201).json({ id: result.request._id, status: result.request.status });
});

// A student rep asks for a hall for their class: one date, or every week.
router.post('/class-requests', auth, requirePermission('requestClassHall'), validate(S.createClass), async (req, res) => {
  const request = await requests.submitClass(req.user, req.body);
  await req.app.locals.notify.requestSent(request);
  res.status(201).json({ id: request._id, status: request.status });
});

// Admins see all requests and event bookings (optionally ?userId=); everyone else only their own.
router.get('/requests', auth, requirePermission('viewRequestsAndHistory'), validate(S.list), async (req, res) => {
  const { status } = req.query;
  const userId = isAdmin(req) ? req.query.userId : req.user.userId;
  const filter = { ...(status && { status }), ...(userId && { userId }) };
  res.json(await present(await FacilityRequest.find(filter).select(WITHOUT_PDF_BYTES).sort({ bookedAt: -1 }).lean()));
});

// Search by facility name / date, one page at a time (admin history page). Non-admins only search their own.
router.get('/requests/filter', auth, requirePermission('viewRequestsAndHistory'), validate(S.filter), async (req, res) => {
  const { facilityName, date } = req.query;
  const filter = {
    ...(!isAdmin(req) && { userId: req.user.userId }),
    ...(facilityName && { facilityName: { $regex: escapeRegex(facilityName), $options: 'i' } }),
    ...(date && { date }),
  };
  const page = await findPage(
    res,
    FacilityRequest.find(filter).select(WITHOUT_PDF_BYTES).sort({ bookedAt: -1, _id: -1 }).lean(),
    FacilityRequest.countDocuments(filter),
    req.query,
  );
  res.json(await present(page));
});

// Admin decision (accept / reject), or withdrawing someone's event, with an optional reason. Everyone affected is notified.
router.post('/requests/:id/status', auth, adminOnly, validate(S.setStatus), async (req, res) => {
  const result = await requests.decide(req.params.id, req.body.status, req.body.reason);
  await notifyOutcome(req.app.locals.notify, result);
  res.json({ status: result.request.status });
});

// The requester withdraws their own request or event (pending, or accepted before the event starts).
router.post('/requests/:id/withdraw', auth, requirePermission('viewRequestsAndHistory'), validate(S.byId), async (req, res) => {
  const { status } = await requests.withdrawOwn(req.params.id, req.user);
  res.json({ status });
});

// The supporting PDF: for the admin, or the requester's own.
router.get('/requests/:id/pdf', auth, requirePermission('viewRequestsAndHistory'), validate(S.byId), sendRequestPdf);

module.exports = router;
