const Lock = require('../models/Lock');
const AppError = require('./AppError');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run fn while holding a named lock, so check-then-write sequences (such as accepting a hall request
 * only if nothing overlapping is accepted) can't interleave, even across server instances.
 * Waits up to ~2 s for the lock, then fails with 409 so the user can retry.
 */
async function withLock(key, fn, { ttlMs = 30000, attempts = 40, waitMs = 50 } = {}) {
  let acquired = false;
  for (let attempt = 0; attempt < attempts && !acquired; attempt += 1) {
    await Lock.deleteOne({ key, expiresAt: { $lt: new Date() } });
    try {
      await Lock.create({ key, expiresAt: new Date(Date.now() + ttlMs) });
      acquired = true;
    } catch (err) {
      if (err.code !== 11000) throw err;
      await sleep(waitMs);
    }
  }
  if (!acquired) throw new AppError(409, 'Someone else is updating this right now. Please try again.', { code: 'BUSY' });
  try {
    return await fn();
  } finally {
    await Lock.deleteOne({ key });
  }
}

/** Everything that books or timetables a facility takes turns, so nothing can slip past another's check. */
const facilityLock = (name, fn) => withLock(`facility:${name}`, fn);

module.exports = { withLock, facilityLock };
