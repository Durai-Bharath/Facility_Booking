/**
 * Convert a hall/auditorium request document for the API.
 * The supporting PDF is included (base64) only when asked for; lists that other users can see never carry it.
 */
function serializeRequest(doc, { includePdf }) {
  const obj = doc.toObject();
  if (!includePdf) {
    delete obj.pdf;
  } else if (obj.pdf?.data) {
    const bytes = obj.pdf.data.buffer ? obj.pdf.data.buffer : obj.pdf.data;
    obj.pdf.data = Buffer.from(bytes).toString('base64');
  }
  return obj;
}

module.exports = { serializeRequest };
