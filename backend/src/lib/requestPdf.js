const FacilityRequest = require('../models/FacilityRequest');
const { isAdmin } = require('../middleware/auth');

/**
 * GET handler that streams a request's supporting PDF. Admins may open any; everyone else only
 * their own. Someone else's request answers 404, the same as a missing one, so ids can't be probed.
 */
async function sendRequestPdf(req, res) {
  const filter = { _id: req.params.id };
  if (!isAdmin(req)) filter.userId = req.user.userId;
  const doc = await FacilityRequest.findOne(filter).select('pdf').lean();
  const data = doc?.pdf?.data;
  if (!data) return res.status(404).json({ error: 'Request or its document not found', code: 'NOT_FOUND' });
  const bytes = Buffer.from(data.buffer ?? data);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': bytes.length,
    'Content-Disposition': `inline; filename="request-${req.params.id}.pdf"`,
    'Cache-Control': 'private, no-store',
  });
  return res.send(bytes);
}

module.exports = { sendRequestPdf };
