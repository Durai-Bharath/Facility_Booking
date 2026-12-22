const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { PERMISSIONS, ROLES } = require('../constants/roles');
const { issuedBeforePasswordChange } = require('../lib/passwords');

// Response bodies keep the original `error` strings (the frontend reads them); `code` is added.

function unauthorized(res, error, code = 'UNAUTHORIZED') {
  return res.status(401).json({ error, code });
}

/**
 * Verifies the Bearer token and loads the user it names.
 * The user's current role is read from the database, so deleting a user or changing their role
 * takes effect immediately rather than when the token expires. A token issued before the user's
 * last password change or reset is rejected, which signs out their other sessions.
 * Sets req.user = { id, userId, role, classKey } (classKey: a student rep's class, else '').
 */
async function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return unauthorized(res, 'No token provided');

  let payload;
  try {
    payload = jwt.verify(header.slice('Bearer '.length).trim(), req.app.locals.config.jwt.secret, { algorithms: ['HS256'] });
  } catch {
    return unauthorized(res, 'Invalid or expired token');
  }
  if (typeof payload?.userId !== 'string') return unauthorized(res, 'Invalid or expired token');

  const user = await User.findOne({ userId: payload.userId }).select('_id userId role classKey passwordChangedAt').lean();
  if (!user) return unauthorized(res, 'Your account no longer exists', 'ACCOUNT_REMOVED');
  if (issuedBeforePasswordChange(payload.iat, user.passwordChangedAt)) {
    return unauthorized(res, 'Your password was changed. Please sign in again.', 'PASSWORD_CHANGED');
  }

  req.user = { id: user._id, userId: user.userId, role: user.role, classKey: user.classKey || '' };
  return next();
}

function forbidden(res, error) {
  return res.status(403).json({ error, code: 'FORBIDDEN' });
}

/** Allow only the given roles. Use after `auth`. */
function authorize(...roles) {
  return (req, res, next) =>
    roles.includes(req.user?.role)
      ? next()
      : forbidden(res, 'You do not have permission to perform this action');
}

/** Allow only roles that hold a named permission from constants/roles.js. */
function requirePermission(permission) {
  const roles = PERMISSIONS[permission];
  if (!roles) throw new Error(`Unknown permission: ${permission}`);
  return authorize(...roles);
}

function adminOnly(req, res, next) {
  return req.user?.role === ROLES.ADMIN ? next() : forbidden(res, 'Admin access required');
}

const isAdmin = (req) => req.user?.role === ROLES.ADMIN;

/**
 * The user a read request is about. Admins may ask about anyone (falling back to themselves);
 * everyone else always gets their own data, whatever they asked for.
 */
function scopedUserId(req, requestedUserId) {
  return isAdmin(req) ? requestedUserId || req.user.userId : req.user.userId;
}

module.exports = { auth, authorize, requirePermission, adminOnly, isAdmin, scopedUserId };
