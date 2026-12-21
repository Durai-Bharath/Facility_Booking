const jwt = require('jsonwebtoken');

// Response bodies are unchanged from the original implementation (the frontend reads `error`);
// `code` is added for programmatic handling.

function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'No token provided', code: 'UNAUTHORIZED' });
  }
  const token = header.slice('Bearer '.length).trim();
  try {
    req.user = jwt.verify(token, req.app.locals.config.jwt.secret);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token', code: 'UNAUTHORIZED' });
  }
}

function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required', code: 'FORBIDDEN' });
  }
  return next();
}

module.exports = { auth, adminOnly };
