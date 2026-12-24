/**
 * Event bookings, and requests the admin decides (docs/DECISIONS.md).
 *
 * Any facility can be booked for an event, for a time range, on weekends and holidays too. Admins and faculty book directly: accepted at once.
 * CSEA sends a request. Student reps send a request when their class needs a hall. A request goes:
 *   pending ──accept──▶ accepted ──withdraw──▶ withdrawn
 *      │  └──reject──▶ rejected
 *      └──withdraw──▶ withdrawn
 * Every step that accepts re-checks under the facility's lock that it is free, so nothing is ever booked twice,
 * and rejects the pending requests it overlaps. An accepted class request becomes a weekly class or a booking;
 * from then on it is changed in the class timetable, not here.
 */
const AppError = require('../lib/AppError');
const Facility = require('../models/Facility');
const FacilityRequest = require('../models/FacilityRequest');
const TimetableEntry = require('../models/TimetableEntry');
const User = require('../models/User');
const time = require('../lib/campusTime');
const { KINDS } = require('../constants/facilityTypes');
const { PERIOD_TIMES } = require('../constants/periods');
const { ROLES } = require('../constants/roles');
const { facilityLock } = require('../lib/lock');
const booking = require('./booking');
const { getType } = require('./facilityTypes');
const { rejectBlocked } = require('./pending');
const schedule = require('./schedule');
const timetable = require('./timetable');

const OPEN = ['pending', 'accepted'];

/** Not closed for maintenance on the date, and not in use at that time. */
async function assertFree(request) {
  await schedule.assertOpen(request.facilityName, request.date);
  if (await schedule.isTaken(request.facilityName, request.date, request)) {
    throw AppError.conflict(`${request.facilityName} is already booked for this time`);
  }
}

const create = async (fields) => (await FacilityRequest.create(fields)).toObject();

const booksDirectly = (user) => [ROLES.ADMIN, ROLES.FACULTY].includes(user.role);

/** Everyone but the admin backs an event with a document. */
const needsPdf = (user) => user.role !== ROLES.ADMIN;

/**
 * Book a facility for an event (admins and faculty) or request it (CSEA).
 * Returns { request, rejected }: rejected are the pending requests this booking overrode.
 */
async function submitEvent(user, fields) {
  if (needsPdf(user) && !fields.pdf) throw AppError.badRequest('A supporting PDF is required for events');
  const facility = await Facility.findOne({ name: fields.facilityName, bookable: true }).lean();
  if (!facility) throw AppError.notFound(`No bookable facility named "${fields.facilityName}"`);
  booking.assertBookable(user.role, fields.date, fields.startTime);

  const event = { ...fields, purpose: 'event', facilityType: facility.type, userId: user.userId };
  if (!booksDirectly(user)) {
    await assertFree(fields);
    return { request: await create({ ...event, status: 'pending' }), rejected: [] };
  }
  return facilityLock(fields.facilityName, async () => {
    await assertFree(fields);
    const request = await create({ ...event, status: 'accepted' });
    return { request, rejected: await rejectBlocked([fields.facilityName]) };
  });
}

/** The weekly class of the rep that a request wants to move to a hall. It must be in the period the request names. */
async function classToMove(user, { entryId, semesterId, day, periodNo, facilityName }) {
  const entry = await TimetableEntry.findOne({ _id: entryId, classKey: user.classKey, semesterId, day, periodNo }).lean();
  if (!entry) throw AppError.notFound('This class is no longer in the timetable');
  if (entry.facilityName === facilityName) throw AppError.badRequest(`This class already has ${facilityName}`);
  return entry;
}

/**
 * A student rep asks for a hall for their class: on `date`, or every week on `day` of a semester. With an entryId,
 * the hall replaces the facility of that weekly class, which keeps what it has until the admin accepts.
 */
async function submitClass(user, fields) {
  if (!user.classKey) throw AppError.badRequest('Your account has no class yet. Ask the administrator to set it.');
  const { facilityName, courseCode, facultyId, periodNo, date, semesterId, day, entryId } = fields;
  let place;
  let movesFrom;
  if (date) {
    place = await booking.checkSlot(user, fields);
    await assertFree({ facilityName, date, ...PERIOD_TIMES[periodNo - 1] });
  } else {
    await timetable.openSemester(semesterId);
    if (entryId) movesFrom = (await classToMove(user, fields)).facilityName;
    place = await timetable.checkChoices(fields, entryId);
  }
  if ((await getType(place.type)).kind !== KINDS.HALL) throw AppError.badRequest(`${facilityName} needs no approval. Reserve it directly.`);
  const when = date ? { date } : { weekly: true, semesterId, day };
  if (await FacilityRequest.exists({ status: 'pending', purpose: 'class', classKey: user.classKey, periodNo, facilityName, ...when })) {
    throw AppError.conflict(`Your class is already waiting for ${facilityName} in this period`);
  }
  return create({
    userId: user.userId, purpose: 'class', facilityName, facilityType: place.type, classKey: user.classKey, courseCode, facultyId, periodNo,
    ...PERIOD_TIMES[periodNo - 1], ...when, ...(entryId && { entryId, movesFrom }),
  });
}

/** Gives a class the hall its accepted request asked for. Returns the pending requests this overrode. */
async function reserveForClass(request) {
  const { classKey, courseCode, facultyId, facilityName, periodNo, date, semesterId, day, entryId } = request;
  if (entryId) return (await timetable.moveEntry(entryId, { courseCode, facultyId, facilityName })).rejected;
  if (request.weekly) {
    return (await timetable.createEntry(classKey, { semesterId, day, periodNo, courseCode, facultyId, facilityName })).rejected;
  }
  const rep = await User.findOne({ userId: request.userId }).select('userId role').lean();
  if (!rep) throw AppError.conflict('The student rep who sent this request no longer exists');
  const user = { id: rep._id, userId: rep.userId, role: rep.role, classKey };
  const slot = { date, periodNo, facilityName, courseCode, facultyId };
  return (await booking.reserve(user, slot, await booking.checkSlot(user, slot))).rejected;
}

/** Moves a request from one status to another, or fails when someone else was faster. reason: why, for the requester. */
async function move(id, from, to, reason) {
  const updated = await FacilityRequest.findOneAndUpdate({ _id: id, status: from }, { status: to, ...(reason && { decisionReason: reason }) }, { returnDocument: 'after' }).select('-pdf').lean();
  if (!updated) throw AppError.conflict('This request changed just now; please reload');
  return updated;
}

function assertWithdrawable(request) {
  if (!OPEN.includes(request.status)) throw AppError.conflict(`Only pending or accepted requests can be withdrawn (this one is ${request.status})`);
  if (request.purpose === 'class' && request.status === 'accepted') {
    throw AppError.conflict('This request became part of the class timetable. Free or remove the class there.');
  }
}

async function accept(request) {
  if (request.purpose === 'event') {
    return facilityLock(request.facilityName, async () => {
      await assertFree(request);
      return { request: await move(request._id, 'pending', 'accepted'), rejected: await rejectBlocked([request.facilityName]) };
    });
  }
  // Accepted first, so that it can't be decided twice and doesn't count as one of the pending requests it overrides.
  const accepted = await move(request._id, 'pending', 'accepted');
  try {
    return { request: accepted, rejected: await reserveForClass(request) };
  } catch (err) {
    await FacilityRequest.updateOne({ _id: request._id }, { status: 'pending' });
    throw err;
  }
}

/**
 * Admin decision. Accepting needs the request to still be pending and the facility free. The optional reason for
 * rejecting or withdrawing is shown and emailed to the requester. Returns the same as submitEvent().
 */
async function decide(id, status, reason) {
  const current = await FacilityRequest.findById(id).select('-pdf').lean();
  if (!current) throw AppError.notFound('Request not found');
  if (status === 'withdrawn') {
    assertWithdrawable(current);
    return { request: await move(id, current.status, status, reason), rejected: [] };
  }
  if (current.status !== 'pending') throw AppError.conflict(`This request has already been ${current.status}`);
  return status === 'accepted' ? accept(current) : { request: await move(id, 'pending', status, reason), rejected: [] };
}

/**
 * The requester withdraws their own request or event booking: any time while pending, or once accepted until
 * the event starts (Q6). Withdrawing an accepted one frees the facility.
 */
async function withdrawOwn(id, user) {
  const current = await FacilityRequest.findById(id).select('-pdf').lean();
  if (!current || current.userId !== user.userId) throw AppError.notFound('Request not found');
  assertWithdrawable(current);
  if (current.status === 'accepted' && time.hasStarted(current.date, current.startTime)) {
    throw AppError.badRequest('This event has already started and can no longer be withdrawn');
  }
  return move(id, current.status, 'withdrawn');
}

module.exports = { submitEvent, submitClass, decide, withdrawOwn };
