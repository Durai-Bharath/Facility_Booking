const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

/** One counter per (client IP, userId) pair: see createLoginLimiter. */
function keyByIpAndUser(req) {
  const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim().toLowerCase() : '';
  return `${ipKeyGenerator(req.ip)}|${userId}`;
}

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
    keyGenerator: keyByIpAndUser,
    handler: (req, res) => {
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait a few minutes and try again.',
        code: 'TOO_MANY_REQUESTS',
      });
    },
  });
}

/** Limits "forgot password" requests: 5 per 15 minutes for one user from one address. */
function createResetLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: keyByIpAndUser,
    handler: (req, res) => {
      res.status(429).json({ error: 'Too many requests. Please wait a few minutes and try again.', code: 'TOO_MANY_REQUESTS' });
    },
  });
}

module.exports = { createLoginLimiter, createResetLimiter };
