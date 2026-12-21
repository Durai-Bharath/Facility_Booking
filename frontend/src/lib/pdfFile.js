// Same limit as the server (backend/src/middleware/upload.js).
export const MAX_PDF_BYTES = 2 * 1024 * 1024

/** An error message for a chosen file, or '' if it is an acceptable PDF. */
export function pdfFileError(file) {
  if (!file) return 'Please attach a supporting PDF.'
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return 'Only PDF files are allowed.'
  if (file.size > MAX_PDF_BYTES) return 'The PDF must be 2 MB or smaller.'
  return ''
}
