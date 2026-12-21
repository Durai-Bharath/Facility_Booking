const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

/**
 * Limits failed login attempts per (client IP, userId) pair.
 * Keying on the userId as well matters on campus networks, where many users share one public IP:
 * one person mistyping a password must not lock everyone else out. Successful logins are not counted.
 */
function createLoginLimiter({ max, windowMs }) {
  return rateLimit({
    windowMs,
    limit: max,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (req) => {
      const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim().toLowerCase() : '';
      return `${ipKeyGenerator(req.ip)}|${userId}`;
    },
    handler: (req, res) => {
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait a few minutes and try again.',
        code: 'TOO_MANY_REQUESTS',
      });
    },
  });
}

module.exports = { createLoginLimiter };
