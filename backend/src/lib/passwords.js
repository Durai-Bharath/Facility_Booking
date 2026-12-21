const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const BCRYPT_ROUNDS = 10;

const hashPassword = (password) => bcrypt.hash(password, BCRYPT_ROUNDS);

/** Whole-second timestamp: JWT `iat` has second precision, so tokens issued in that second stay valid. */
function changedNow() {
  return new Date(Math.floor(Date.now() / 1000) * 1000);
}

/** True when a token (by its `iat`, in seconds) predates the user's last password change. */
function issuedBeforePasswordChange(iat, passwordChangedAt) {
  if (!passwordChangedAt) return false;
  return typeof iat !== 'number' || iat < Math.floor(new Date(passwordChangedAt).getTime() / 1000);
}

function signToken(user, jwtConfig) {
  return jwt.sign({ userId: user.userId, role: user.role }, jwtConfig.secret, { algorithm: 'HS256', expiresIn: jwtConfig.expiresIn });
}

module.exports = { hashPassword, changedNow, issuedBeforePasswordChange, signToken, BCRYPT_ROUNDS };
