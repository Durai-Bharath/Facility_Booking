const mongoose = require('mongoose');
const multer = require('multer');
const AppError = require('../lib/AppError');
const logger = require('../lib/logger');

/**
 * Translate known library errors into client-safe AppErrors.
 * Returns null for anything unexpected, which is then reported as a generic 500.
 */
function toAppError(err) {
  if (err instanceof AppError) return err;

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return new AppError(413, 'File is too large');
    return AppError.badRequest('Invalid file upload');
  }

  if (err instanceof mongoose.Error.CastError) {
    return AppError.badRequest(`Invalid value for ${err.path}`);
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return new AppError(400, 'Validation failed', { code: 'VALIDATION_ERROR', details });
  }

  if (err?.code === 11000) {
    const fields = Object.keys(err.keyValue || err.keyPattern || {});
    return new AppError(409, `A record with this ${fields.join(', ') || 'value'} already exists`, {
      code: 'DUPLICATE',
    });
  }

  // body-parser (express.json) errors
  if (err?.type === 'entity.parse.failed') return AppError.badRequest('Request body is not valid JSON');
  if (err?.type === 'entity.too.large') return new AppError(413, 'Request body is too large');

  return null;
}

// Express recognises error handlers by their four-argument signature.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const appError = toAppError(err);

  if (!appError) {
    logger.error(`Unhandled error on ${req.method} ${req.originalUrl}`, err);
    return res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
  }

  if (appError.status >= 500) logger.error(`${req.method} ${req.originalUrl}: ${appError.message}`);

  const body = { error: appError.message, code: appError.code };
  if (appError.details) body.details = appError.details;
  return res.status(appError.status).json(body);
}

function notFound(req, res, next) {
  next(AppError.notFound(`Route not found: ${req.method} ${req.path}`));
}

module.exports = { errorHandler, notFound, toAppError };
