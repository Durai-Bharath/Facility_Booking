const mongoose = require('mongoose');

/** Short-lived named locks (lib/lock.js). Expired locks are removed by a TTL index and on acquire. */
const lockSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
});
lockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model('Lock', lockSchema);
