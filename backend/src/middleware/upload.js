const multer = require('multer');
const AppError = require('../lib/AppError');

const MAX_PDF_BYTES = 2 * 1024 * 1024;

/** Accepts a single in-memory PDF (max 2 MB) in the given form field. */
function singlePdf(fieldName) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PDF_BYTES, files: 1 },
    fileFilter: (req, file, cb) => {
      if (file.mimetype === 'application/pdf') cb(null, true);
      else cb(new AppError(400, 'Only PDF files are allowed', { code: 'INVALID_FILE_TYPE' }));
    },
  }).single(fieldName);
}

module.exports = { singlePdf, MAX_PDF_BYTES };
