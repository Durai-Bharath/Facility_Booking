/**
 * Hall and auditorium request workflow (docs/DECISIONS.md Q1, Q4, Q6).
 *   pending ──accept──▶ accepted ──withdraw──▶ withdrawn
 *      │  └──reject──▶ rejected
 *      └──withdraw──▶ withdrawn
 * Accepting re-checks overlaps under a lock, so two overlapping requests can never both be accepted.
 */
const AppError = require('../lib/AppError');
const Facility = require('../models/Facility');
const time = require('../lib/campusTime');
const { withLock } = require('../lib/lock');
const { assertBookable } = require('./booking');

/** Hall requests are keyed by hallName, auditorium requests by venue. */
const KINDS = {
  hall: { field: 'hallName', label: 'Hall' },
  auditorium: { field: 'venue', label: 'Auditorium' },
};

const overlapping = (req) => ({
  date: req.date,
  startTime: { $lt: req.endTime },
  endTime: { $gt: req.startTime },
});

/** A new request must be in the future, within the role's window, and not overlap an accepted one. */
async function assertCanRequest(Model, kind, user, fields) {
  assertBookable(user.role, fields.date, fields.startTime);
  if (kind === 'auditorium' && !(await Facility.exists({ name: fields.venue, type: 'auditorium', bookable: true }))) {
    throw AppError.badRequest(`${fields.venue} is not an auditorium that can be requested`);
  }
  const { field, label } = KINDS[kind];
  const clash = await Model.exists({ [field]: fields[field], status: 'accepted', ...overlapping(fields) });
  if (clash) throw AppError.conflict(`${label} already booked for this time slot`);
}

/**
 * Admin decision. Accepting needs the request to still be pending and nothing overlapping accepted;
 * overlapping pending requests are then rejected. Returns the updated request.
 */
async function decide(Model, kind, id, status) {
  const current = await Model.findById(id).select('-pdf').lean();
  if (!current) throw AppError.notFound('Request not found');
  const { field, label } = KINDS[kind];

  if (status === 'withdrawn') {
    if (!['pending', 'accepted'].includes(current.status)) {
      throw AppError.conflict(`Only pending or accepted requests can be withdrawn (this one is ${current.status})`);
    }
    return Model.findByIdAndUpdate(id, { status }, { returnDocument: 'after' }).select('-pdf');
  }
  if (current.status !== 'pending') throw AppError.conflict(`This request has already been ${current.status}`);
  if (status === 'rejected') {
    const updated = await Model.findOneAndUpdate({ _id: id, status: 'pending' }, { status }, { returnDocument: 'after' }).select('-pdf');
    if (!updated) throw AppError.conflict('This request was decided by someone else just now');
    return updated;
  }

  return withLock(`${kind}:${current[field]}:${current.date}`, async () => {
    const clash = await Model.exists({ _id: { $ne: id }, [field]: current[field], status: 'accepted', ...overlapping(current) });
    if (clash) throw AppError.conflict(`${label} is already booked for an overlapping time`);
    const accepted = await Model.findOneAndUpdate({ _id: id, status: 'pending' }, { status: 'accepted' }, { returnDocument: 'after' }).select('-pdf');
    if (!accepted) throw AppError.conflict('This request was decided by someone else just now');
    await Model.updateMany(
      { _id: { $ne: id }, [field]: current[field], status: 'pending', ...overlapping(current) },
      { status: 'rejected' },
    );
    return accepted;
  });
}

/**
 * The requester withdraws their own request: any time while pending, or once accepted until the event
 * starts (Q6). Withdrawing an accepted request frees the slot.
 */
async function withdrawOwn(Model, id, user) {
  const current = await Model.findById(id).select('-pdf').lean();
  if (!current || current.userId !== user.userId) throw AppError.notFound('Request not found');
  if (!['pending', 'accepted'].includes(current.status)) {
    throw AppError.conflict(`This request is already ${current.status}`);
  }
  if (current.status === 'accepted' && time.hasStarted(current.date, current.startTime)) {
    throw AppError.badRequest('This event has already started and can no longer be withdrawn');
  }
  const updated = await Model.findOneAndUpdate(
    { _id: id, status: current.status },
    { status: 'withdrawn' },
    { returnDocument: 'after' },
  ).select('-pdf');
  if (!updated) throw AppError.conflict('This request changed just now; please reload');
  return updated;
}

module.exports = { assertCanRequest, decide, withdrawOwn };
