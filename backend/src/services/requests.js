/**
 * Hall bookings (docs/DECISIONS.md Q1, Q4, Q6).
 * Admins and faculty book a hall directly: the booking is accepted at once. CSEA and student reps send a request:
 *   pending ──accept──▶ accepted ──withdraw──▶ withdrawn
 *      │  └──reject──▶ rejected
 *      └──withdraw──▶ withdrawn
 * Every step that accepts re-checks overlaps under a lock, so two overlapping bookings can never both be
 * accepted, and it rejects the pending requests it overlaps.
 */
const AppError = require('../lib/AppError');
const HallRequest = require('../models/HallRequest');
const time = require('../lib/campusTime');
const { ROLES } = require('../constants/roles');
const { withLock } = require('../lib/lock');
const { assertBookable } = require('./booking');

const overlapping = (req) => ({
  hallName: req.hallName,
  date: req.date,
  startTime: { $lt: req.endTime },
  endTime: { $gt: req.startTime },
});

const hallLock = ({ hallName, date }, fn) => withLock(`hall:${hallName}:${date}`, fn);

async function assertHallFree(request) {
  const clash = await HallRequest.exists({ _id: { $ne: request._id }, status: 'accepted', ...overlapping(request) });
  if (clash) throw AppError.conflict('Hall already booked for this time slot');
}

/** Rejects the pending requests a newly accepted one overlaps, and returns them. */
async function rejectOverlappingPending(request) {
  const pending = await HallRequest.find({ _id: { $ne: request._id }, status: 'pending', ...overlapping(request) }).select('-pdf').lean();
  const rejected = [];
  for (const { _id } of pending) {
    const updated = await HallRequest.findOneAndUpdate({ _id, status: 'pending' }, { status: 'rejected' }, { returnDocument: 'after' }).select('-pdf').lean();
    if (updated) rejected.push(updated);
  }
  return rejected;
}

const booksDirectly = (user) => [ROLES.ADMIN, ROLES.FACULTY].includes(user.role);

/**
 * Create a hall booking (admins and faculty: accepted at once) or a pending request (CSEA, student reps).
 * Returns { request, overlapped }: overlapped are the pending requests this booking rejected.
 */
async function submit(user, fields) {
  assertBookable(user.role, fields.date, fields.startTime);
  if (!booksDirectly(user)) {
    await assertHallFree(fields);
    return { request: await HallRequest.create({ ...fields, userId: user.userId, status: 'pending' }), overlapped: [] };
  }
  return hallLock(fields, async () => {
    await assertHallFree(fields);
    const booking = await HallRequest.create({ ...fields, userId: user.userId, status: 'accepted' });
    return { request: booking, overlapped: await rejectOverlappingPending(booking) };
  });
}

/** Admin decision. Accepting needs the request to still be pending and nothing overlapping accepted. Returns the same as submit(). */
async function decide(id, status) {
  const current = await HallRequest.findById(id).select('-pdf').lean();
  if (!current) throw AppError.notFound('Request not found');

  if (status === 'withdrawn') {
    if (!['pending', 'accepted'].includes(current.status)) {
      throw AppError.conflict(`Only pending or accepted requests can be withdrawn (this one is ${current.status})`);
    }
    return { request: await HallRequest.findByIdAndUpdate(id, { status }, { returnDocument: 'after' }).select('-pdf'), overlapped: [] };
  }
  if (current.status !== 'pending') throw AppError.conflict(`This request has already been ${current.status}`);

  const settle = async () => {
    const updated = await HallRequest.findOneAndUpdate({ _id: id, status: 'pending' }, { status }, { returnDocument: 'after' }).select('-pdf');
    if (!updated) throw AppError.conflict('This request was decided by someone else just now');
    return updated;
  };
  if (status === 'rejected') return { request: await settle(), overlapped: [] };
  return hallLock(current, async () => {
    await assertHallFree(current);
    const request = await settle();
    return { request, overlapped: await rejectOverlappingPending(current) };
  });
}

/**
 * The requester withdraws their own request: any time while pending, or once accepted until the event
 * starts (Q6). Withdrawing an accepted request frees the slot.
 */
async function withdrawOwn(id, user) {
  const current = await HallRequest.findById(id).select('-pdf').lean();
  if (!current || current.userId !== user.userId) throw AppError.notFound('Request not found');
  if (!['pending', 'accepted'].includes(current.status)) {
    throw AppError.conflict(`This request is already ${current.status}`);
  }
  if (current.status === 'accepted' && time.hasStarted(current.date, current.startTime)) {
    throw AppError.badRequest('This event has already started and can no longer be withdrawn');
  }
  const updated = await HallRequest.findOneAndUpdate(
    { _id: id, status: current.status },
    { status: 'withdrawn' },
    { returnDocument: 'after' },
  ).select('-pdf');
  if (!updated) throw AppError.conflict('This request changed just now; please reload');
  return updated;
}

module.exports = { booksDirectly, submit, decide, withdrawOwn };
