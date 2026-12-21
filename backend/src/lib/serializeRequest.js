/**
 * Convert a hall/auditorium request (document or lean object) for the API. The supporting PDF is
 * never inlined: lists say `hasPdf`, and the file itself comes from GET /…-requests/:id/pdf.
 * Query with `.select('-pdf.data')` so the bytes aren't even loaded.
 */
function serializeRequest(doc) {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.hasPdf = Boolean(obj.pdf?.contentType || obj.pdf?.data);
  delete obj.pdf;
  return obj;
}

const WITHOUT_PDF_BYTES = '-pdf.data';

module.exports = { serializeRequest, WITHOUT_PDF_BYTES };
