const { isAdmin } = require('../middleware/auth');

/**
 * GET handler that streams a request's supporting PDF. Admins may open any; everyone else only
 * their own. Someone else's request answers 404, the same as a missing one, so ids can't be probed.
 */
function sendRequestPdf(Model, label) {
  return async (req, res) => {
    const filter = { _id: req.params.id };
    if (!isAdmin(req)) filter.userId = req.user.userId;
    const doc = await Model.findOne(filter).select('pdf eventName').lean();
    const data = doc?.pdf?.data;
    if (!data) return res.status(404).json({ error: `${label} request or its document not found`, code: 'NOT_FOUND' });
    const bytes = Buffer.from(data.buffer ?? data);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': bytes.length,
      'Content-Disposition': `inline; filename="${label.toLowerCase()}-request-${req.params.id}.pdf"`,
      'Cache-Control': 'private, no-store',
    });
    return res.send(bytes);
  };
}

module.exports = { sendRequestPdf };
